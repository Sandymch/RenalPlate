<script setup>
const currentYear = new Date().getFullYear()
</script>

<template>
    <footer class="app-footer">
        <p class="footer-text">
            &copy; {{ currentYear }} RenalPlate. All rights reserved.
        </p>
    </footer>
</template>

<style scoped>
.app-footer {
    background: var(--surface, #ffffff);
    color: var(--muted, #535f76);
    border-top: 1px solid var(--line, #dce1ea);
}

.footer-text {
    margin: 0;
    padding: 1rem;
    text-align: center;
    font-size: 0.875rem;
}
</style>