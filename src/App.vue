<script setup>
import AppHeader from '@/components/layout/AppHeader.vue'
import { useUiState } from '@/composables/useUiState'

const { state } = useUiState()
</script>

<template>
  <div class="shell" :class="{ 'is-focus': state.focusMode }">
    <AppHeader />
    <div class="shell__body">
      <router-view />
    </div>
  </div>
</template>
