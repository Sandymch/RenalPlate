"""Lifecycle timing for the pinned Transformers CPU diagnostic image."""

from collections import Counter
from contextlib import contextmanager
from functools import wraps
from pathlib import Path
from threading import Event, Lock, Thread
from time import monotonic
from unittest.mock import patch


class StartupTrace:
    def __init__(self, logger, heartbeat_seconds=15):
        self.logger = logger
        self.heartbeat_seconds = heartbeat_seconds
        self.started = monotonic()
        self.lock = Lock()
        self.active = {}
        self.completed = Counter()
        self.seconds = Counter()

    @contextmanager
    def phase(self, label, *, announce=True):
        key = object()
        started = monotonic()
        with self.lock:
            self.active[key] = (label, started)
        if announce:
            self.logger.info("startup begin phase=%s since_start_s=%.3f", label, started - self.started)
        succeeded = False
        try:
            yield
            succeeded = True
        finally:
            elapsed = monotonic() - started
            with self.lock:
                del self.active[key]
                self.completed[label] += 1
                self.seconds[label] += elapsed
            if announce or not succeeded:
                self.logger.info("startup end phase=%s elapsed_s=%.3f success=%s", label, elapsed, succeeded)

    def snapshot(self):
        now = monotonic()
        with self.lock:
            active = [
                f"{name}:{now - started:.1f}s"
                for name, started in self.active.values()
            ]
            completed = dict(self.completed)
            summed = {key: round(value, 3) for key, value in self.seconds.items()}
        try:
            memory_bytes = int(Path("/sys/fs/cgroup/memory.current").read_text(encoding="ascii"))
        except (OSError, ValueError):
            memory_bytes = None
        self.logger.info(
            "startup heartbeat since_start_s=%.1f active=%s completed=%s sum_worker_s=%s cgroup_memory_bytes=%s",
            now - self.started, active, completed, summed, memory_bytes,
        )

    @contextmanager
    def heartbeat(self):
        stopped = Event()

        def report():
            while not stopped.wait(self.heartbeat_seconds):
                self.snapshot()

        thread = Thread(target=report, name="startup-diagnostics", daemon=True)
        thread.start()
        try:
            yield
        finally:
            stopped.set()
            thread.join()
            self.snapshot()

    def timed(self, function, phase):
        @wraps(function)
        def wrapped(*args, **kwargs):
            with self.phase(phase(*args, **kwargs)):
                return function(*args, **kwargs)
        return wrapped

    @contextmanager
    def transformers(self, model_class):
        import transformers
        from transformers import core_model_loading, modeling_utils
        from transformers.utils import logging as transformers_logging

        if transformers.__version__ != "5.23.0":
            raise RuntimeError("Startup diagnostics require Transformers 5.23.0.")

        def materialize(tensor, device=None, dtype=None):
            # Mirrors _materialize_copy in Transformers 5.23.0. A mapped
            # tensor's first page faults can occur during .to(), too.
            with self.phase("tensor_slice_materialization", announce=False):
                tensor = tensor[...]
            if dtype is not None or device is not None:
                cast = dtype is not None and dtype != tensor.dtype
                label = f"tensor_to_{dtype}" if cast else "tensor_to_without_dtype_change"
                with self.phase(label, announce=False):
                    tensor = tensor.to(device=device, dtype=dtype)
            return tensor

        progress_enabled = transformers_logging.is_progress_bar_enabled()
        transformers_logging.disable_progress_bar()
        self.logger.info("startup diagnostics transformers=%s progress_bars=disabled", transformers.__version__)
        try:
            with (
                patch.object(model_class, "__init__", self.timed(
                    model_class.__init__, lambda *_a, **_kw: "model_constructor",
                )),
                patch.object(modeling_utils, "safe_open", self.timed(
                    modeling_utils.safe_open,
                    lambda file, *_a, **kw: f"shard_open:{Path(file).name}:{kw.get('backend', 'default')}",
                )),
                patch.object(modeling_utils, "convert_and_load_state_dict_in_model", self.timed(
                    modeling_utils.convert_and_load_state_dict_in_model,
                    lambda *_a, **_kw: "checkpoint_materialization_and_assignment",
                )),
                patch.object(model_class, "_finalize_model_loading", staticmethod(self.timed(
                    model_class._finalize_model_loading, lambda *_a, **_kw: "model_finalization",
                ))),
                patch.object(core_model_loading, "_materialize_copy", materialize),
            ):
                yield
        finally:
            if progress_enabled:
                transformers_logging.enable_progress_bar()
