"""Publish a committed, frontend-only snapshot to Deployxa's Git branch."""

import argparse
import json
import os
from pathlib import Path, PurePosixPath
import re
import subprocess
import tempfile


ROOT = Path(__file__).resolve().parents[1]
BRANCH = "refs/heads/deploy/frontend"
FRONTEND_PATHS = (
    ".env.production", "src", "public", "vite-plugins", "index.html", "vite.config.js",
    "package.json", "package-lock.json", "backend/data/tfda_first_batch.json",
    "scripts/build_frontend_release.mjs",
)
SENSITIVE_PATH = re.compile(
    r"^(\.env(?:\..*)?|dockerfile(?:\..*)?|.*\.(pem|key|p12|pfx|tfstate)(?:\..*)?|"
    r".*service[-_]?account.*\.json|credentials\.json)$", re.IGNORECASE,
)


def git(*args, data=None, env=None):
    return subprocess.run(
        ("git", *args), cwd=ROOT, input=data, stdout=subprocess.PIPE, env=env, check=True,
    ).stdout


def frontend_entries(commit):
    entries = {}
    listing = git("ls-tree", "-r", "-z", "--full-tree", commit, "--", *FRONTEND_PATHS)
    for entry in listing.rstrip(b"\0").split(b"\0"):
        info, path = entry.split(b"\t", 1)
        mode, kind, blob = info.split()
        parts = PurePosixPath(os.fsdecode(path)).parts
        if kind != b"blob" or mode not in (b"100644", b"100755") or (path != b".env.production" and any(
            SENSITIVE_PATH.fullmatch(part) for part in parts
        )):
            raise ValueError(f"Unexpected release input: {os.fsdecode(path)}")
        entries[path] = (mode, blob)
    for path in (".env.production", "package.json", "package-lock.json", "src/main.js", "vite.config.js",
                 "backend/data/tfda_first_batch.json"):
        if os.fsencode(path) not in entries:
            raise ValueError(f"Missing committed frontend input: {path}")
    return entries


def stage_generated_file(entries, path, payload):
    blob = git("hash-object", "-w", "--stdin", data=payload).strip()
    entries[os.fsencode(path)] = (b"100644", blob)


def release_tree(entries, source, build_script):
    package = json.loads(git("show", f"{source}:package.json"))
    package["scripts"]["build"] = "node scripts/build_frontend_release.mjs"
    stage_generated_file(entries, "package.json", (json.dumps(package, indent=2) + "\n").encode())
    stage_generated_file(entries, "scripts/build_frontend_release.mjs", build_script)
    for name in ("Dockerfile", "nginx.conf"):
        template = f"scripts/frontend_release/{name}"
        target = name if name == "Dockerfile" else template
        stage_generated_file(entries, target, git("show", f"{source}:{template}"))
    stage_generated_file(entries, "public/release.json", (json.dumps({"sourceCommit": source}) + "\n").encode())
    with tempfile.TemporaryDirectory() as temp:
        env = {**os.environ, "GIT_INDEX_FILE": str(Path(temp) / "frontend.index")}
        index = b"".join(mode + b" " + blob + b"\t" + path + b"\0"
                         for path, (mode, blob) in sorted(entries.items()))
        git("update-index", "-z", "--index-info", data=index, env=env)
        return git("write-tree", env=env).decode().strip()


def publish(remote, source, entries, build_script):
    # Fetch the advertised branch tip and preserve release history. The push is fast-forward only.
    advertised = git("ls-remote", "--refs", "--", remote, BRANCH).split()
    parents = []
    if advertised:
        parent = advertised[0].decode()
        git("fetch", "--no-tags", "--no-write-fetch-head", "--", remote, BRANCH)
        parents = ["-p", parent]
    tree = release_tree(entries, source, build_script)
    if parents and tree == git("rev-parse", f"{parents[1]}^{{tree}}").decode().strip():
        print(f"Already published: {parents[1]}")
        return
    release = git("commit-tree", tree, *parents, "-m", f"Publish frontend from {source}").decode().strip()
    git("push", "--", remote, f"{release}:{BRANCH}")
    print(f"Published release commit: {release}")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", default="HEAD", help="Git commit, tag or branch to release")
    parser.add_argument("--remote", default="origin", help="Existing Git remote name")
    parser.add_argument("--push", action="store_true", help="Push the generated commit and trigger auto-deploy")
    args = parser.parse_args()
    try:
        source = git("rev-parse", "--verify", "--end-of-options", f"{args.source}^{{commit}}").decode().strip()
        entries = frontend_entries(source)
        build_path = b"scripts/build_frontend_release.mjs"
        # Allow releasing an older app commit with the current checked-in publishing tool.
        build_script = (git("cat-file", "blob", entries[build_path][1].decode()) if build_path in entries
                        else (ROOT / os.fsdecode(build_path)).read_bytes())
        print(f"Source: {source}; target: {args.remote}/{BRANCH.removeprefix('refs/heads/')}")
        print(f"Frontend inputs: {len(entries)} committed files. Working-tree app changes are excluded.", flush=True)
        if args.push:
            if args.remote not in git("remote").decode().splitlines():
                raise ValueError("Pass the name of an existing Git remote.")
            publish(args.remote, source, entries, build_script)
        else:
            print("Preview only. No commit created or pushed.")
    except (OSError, ValueError, subprocess.CalledProcessError) as error:
        parser.exit(1, f"{error}\n")


if __name__ == "__main__":
    main()
