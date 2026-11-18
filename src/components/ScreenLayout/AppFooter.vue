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
    color: var(--rp-muted);
    background: transparent;
}

.footer-text {
    margin: 0;
    padding: 1rem;
    text-align: center;
    font-size: 0.875rem;
}
</style>