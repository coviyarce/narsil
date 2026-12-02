<script setup>
// A region of the shell that a later package fills: a visible heading and one plain sentence about what goes here.
defineProps({
  title: { type: String, required: true },
  empty: { type: String, required: true },
  hint: { type: String, default: '' }
})
</script>

<template>
  <div class="ns-pane">
    <h2 class="ns-pane__title">{{ title }}</h2>
    <p class="ns-pane__empty">{{ empty }}</p>
    <p v-if="hint" class="ns-pane__hint">{{ hint }}</p>
  </div>
</template>
