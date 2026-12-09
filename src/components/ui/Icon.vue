<script setup>
import { computed } from 'vue'

/**
 * 统一图标组件（内联 SVG，无外部依赖）
 */
const props = defineProps({
  name: { type: String, required: true },
  size: { type: [Number, String], default: 16 },
  strokeWidth: { type: [Number, String], default: 1.7 }
})

const PATHS = {
  menu: 'M3.5 6.5h17M3.5 12h17M3.5 17.5h17',
  play: 'M8.5 5.2 19 12 8.5 18.8V5.2z',
  pause: 'M9.2 5v14M14.8 5v14',
  restart: 'M20.5 12a8.5 8.5 0 1 1-2.6-6.1M20.5 4.2v5.2h-5.2',
  grid: 'M3.5 9.2h17M3.5 14.8h17M9.2 3.5v17M14.8 3.5v17',
  asymptote: 'M12 3.8v3.1M12 10.4v3.1M12 17v3.1M4 12h3.6M16.4 12H20',
  zoomIn: 'M11 4.2a6.8 6.8 0 1 0 0 13.6 6.8 6.8 0 0 0 0-13.6zM20 20l-4.3-4.3M11 8.2v5.6M8.2 11h5.6',
  zoomOut: 'M11 4.2a6.8 6.8 0 1 0 0 13.6 6.8 6.8 0 0 0 0-13.6zM20 20l-4.3-4.3M8.2 11h5.6',
  expand: 'M8.5 3.5H3.5v5M15.5 3.5h5v5M8.5 20.5h-5v-5M15.5 20.5h5v-5',
  shrink: 'M3.5 8.5h5v-5M20.5 8.5h-5v-5M3.5 15.5h5v5M20.5 15.5h-5v5',
  plus: 'M12 5.5v13M5.5 12h13',
  trash: 'M4.5 7h15M9.5 7V4.5h5V7M6.5 7l.9 12.5h9.2L17.5 7',
  eye: 'M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12zM12 9.2a2.8 2.8 0 1 0 0 5.6 2.8 2.8 0 0 0 0-5.6z',
  eyeOff: 'M4 4l16 16M10.4 6.1A9.6 9.6 0 0 1 12 6c6 0 9.5 6 9.5 6a16.6 16.6 0 0 1-3 3.7M6.4 8.2A16.4 16.4 0 0 0 2.5 12S6 18 12 18a9.7 9.7 0 0 0 3.6-.7',
  chevronDown: 'M6.5 9.5 12 15l5.5-5.5',
  chevronRight: 'M9.5 6.5 15 12l-5.5 5.5',
  alert: 'M12 8.4v5M12 16.9h.01M10.3 4 2.7 17.2a2 2 0 0 0 1.7 3h15.2a2 2 0 0 0 1.7-3L13.7 4a2 2 0 0 0-3.4 0z',
  info: 'M12 3.2a8.8 8.8 0 1 0 0 17.6 8.8 8.8 0 0 0 0-17.6zM12 11v6M12 7.8h.01',
  check: 'M4.5 12.5 9.5 17.5 19.5 6.5',
  function: 'M5 19c2.2 0 3-1.6 3.4-3.6L10.4 5.6C10.8 3.6 11.8 3 13.2 3M6.4 11.4h6.8M14.5 13.2l5 5.6M19.5 13.2l-5 5.6',
  book: 'M4 4.5h6a3 3 0 0 1 3 3v13a2.4 2.4 0 0 0-2.4-2.4H4V4.5zM20 4.5h-6a3 3 0 0 0-3 3v13a2.4 2.4 0 0 1 2.4-2.4H20V4.5z',
  lab: 'M9 3.5h6M10.2 3.5v5.2L4.8 18a2.2 2.2 0 0 0 1.9 3.3h10.6a2.2 2.2 0 0 0 1.9-3.3l-5.4-9.3V3.5M7.4 14.6h9.2',
  arrowRight: 'M4.5 12h14M13 6.5l5.5 5.5L13 17.5',
  arrowLeft: 'M19.5 12h-14M11 6.5 5.5 12 11 17.5',
  target: 'M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17zM12 8.2a3.8 3.8 0 1 0 0 7.6 3.8 3.8 0 0 0 0-7.6z',
  layers: 'M12 3.5 3 8l9 4.5L21 8l-9-4.5zM3 12.5 12 17l9-4.5M3 16.8 12 21.3l9-4.5',
  compass: 'M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17zM15.6 8.4l-2 5.2-5.2 2 2-5.2 5.2-2z',
  code: 'M9 7.5 4.5 12 9 16.5M15 7.5 19.5 12 15 16.5',
  download: 'M12 3.8v10.4M7.8 10.2 12 14.4l4.2-4.2M4.5 19.6h15'
}

const FILLED = new Set(['play'])

const path = computed(() => PATHS[props.name] ?? PATHS.info)
const filled = computed(() => FILLED.has(props.name))
</script>

<template>
  <svg
    class="icon"
    :width="size"
    :height="size"
    viewBox="0 0 24 24"
    :fill="filled ? 'currentColor' : 'none'"
    :stroke="filled ? 'none' : 'currentColor'"
    :stroke-width="strokeWidth"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
  >
    <path :d="path" />
  </svg>
</template>

<style scoped>
.icon {
  flex: none;
  display: block;
}
</style>
