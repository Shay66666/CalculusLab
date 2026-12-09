<script setup>
/**
 * 多元微积分 · 共享三维图（Plotly）
 *
 * 为什么用 Plotly：项目已有依赖，`plotly.js-dist-min` 可以按需 `import()` 加载，
 * 不会拖慢已有的二维实验。**不引入任何新的三维框架。**
 *
 * 硬规矩：
 *  - 组件卸载时必须 `Plotly.purge()`：Plotly 在 DOM 上挂了不少事件与 canvas，
 *    不清会泄漏（切来切去几次内存就上去了）。
 *  - 加载失败要如实显示，不留一块空白。
 *  - 数据（traces）由调用方算好传进来，本组件不做任何数学。
 */
import { onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'

const props = defineProps({
  /** Plotly 数据数组 */
  traces: { type: Array, default: () => [] },
  /** Plotly layout 局部覆盖 */
  layout: { type: Object, default: () => ({}) },
  /** 高度（px），默认自适应父容器 */
  height: { type: Number, default: 0 },
  /** 类型：'3d' | '2d' */
  kind: { type: String, default: '3d' },
  /** 坐标轴标题 */
  axes: { type: Object, default: () => ({ x: 'x', y: 'y', z: 'z' }) },
  /** 状态行文字 */
  status: { type: String, default: '' }
})

const host = ref(null)
const loading = ref(true)
const failed = ref(false)
const PlotlyLib = shallowRef(null)

let destroyed = false

async function ensureLib() {
  if (PlotlyLib.value) return PlotlyLib.value
  // 动态 import：只有进到这个实验才会下载 plotly 的 chunk
  const mod = await import('plotly.js-dist-min')
  PlotlyLib.value = mod.default ?? mod
  return PlotlyLib.value
}

function baseLayout() {
  const is3d = props.kind === '3d'
  const { x, y, z } = props.axes
  if (is3d) {
    return {
      margin: { l: 0, r: 0, t: 8, b: 0 },
      paper_bgcolor: 'rgba(0,0,0,0)',
      plot_bgcolor: 'rgba(0,0,0,0)',
      scene: {
        xaxis: { title: x, showbackground: false, gridcolor: 'rgba(16,30,54,0.10)', zerolinecolor: 'rgba(16,30,54,0.25)' },
        yaxis: { title: y, showbackground: false, gridcolor: 'rgba(16,30,54,0.10)', zerolinecolor: 'rgba(16,30,54,0.25)' },
        zaxis: { title: z, showbackground: false, gridcolor: 'rgba(16,30,54,0.10)', zerolinecolor: 'rgba(16,30,54,0.25)' },
        aspectmode: 'cube',
        camera: { eye: { x: 1.55, y: 1.55, z: 1.1 } }
      },
      showlegend: true,
      legend: { x: 0.01, y: 0.99, bgcolor: 'rgba(255,255,255,0.75)', font: { size: 9 } }
    }
  }
  return {
    margin: { l: 40, r: 12, t: 8, b: 30 },
    paper_bgcolor: 'rgba(0,0,0,0)',
    plot_bgcolor: 'rgba(0,0,0,0)',
    xaxis: { title: x, gridcolor: 'rgba(16,30,54,0.08)', zerolinecolor: 'rgba(16,30,54,0.25)' },
    yaxis: { title: y, gridcolor: 'rgba(16,30,54,0.08)', zerolinecolor: 'rgba(16,30,54,0.25)' },
    showlegend: true,
    legend: { x: 0.01, y: 0.99, bgcolor: 'rgba(255,255,255,0.75)', font: { size: 9 } }
  }
}

const config = {
  displayModeBar: true,
  displaylogo: false,
  responsive: true,
  modeBarButtonsToRemove: ['toImage', 'sendDataToCloud', 'lasso2d', 'select2d'],
  scrollZoom: true
}

async function render() {
  if (!host.value || destroyed) return
  try {
    const Plotly = await ensureLib()
    if (!host.value || destroyed) return
    const layout = {
      ...baseLayout(),
      ...props.layout,
      ...(props.height ? { height: props.height } : {})
    }
    // 合并 scene / xaxis 这类嵌套字段，避免整块被覆盖
    if (props.layout?.scene) layout.scene = { ...baseLayout().scene, ...props.layout.scene }
    if (props.layout?.xaxis) layout.xaxis = { ...baseLayout().xaxis, ...props.layout.xaxis }
    if (props.layout?.yaxis) layout.yaxis = { ...baseLayout().yaxis, ...props.layout.yaxis }
    await Plotly.react(host.value, props.traces, layout, config)
    loading.value = false
    failed.value = false
  } catch (e) {
    failed.value = true
    loading.value = false
    // 不静默吞掉：控制台留一条，界面也显示
    console.error('[plot] 三维图渲染失败：', e?.message ?? e)
  }
}

onMounted(async () => {
  await render()
})
watch(
  () => [props.traces, props.layout],
  () => {
    if (!loading.value) render()
    else render()
  },
  { deep: false }
)

onBeforeUnmount(async () => {
  destroyed = true
  const el = host.value
  if (el && PlotlyLib.value) {
    try {
      PlotlyLib.value.purge(el)
    } catch {
      /* 已经清过就忽略 */
    }
  }
  host.value = null
})
</script>

<template>
  <div class="plot">
    <div ref="host" class="plot__host" />
    <div v-if="loading && !failed" class="plot__hint">正在加载三维绘图（首次需下载约 4.7 MB 绘图库，可能需要十几秒）…</div>
    <div v-if="failed" class="plot__err">
      三维图渲染失败。可能是 WebGL 不可用 —— 其余读数与公式不受影响。
    </div>
    <div v-if="status" class="plot__status mono">{{ status }}</div>
  </div>
</template>

<style scoped>
.plot {
  position: relative;
  width: 100%;
  height: 100%;
  min-height: 0;
}
.plot__host {
  width: 100%;
  height: 100%;
  min-height: 0;
}
.plot__hint {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 11px;
  color: var(--ink-400);
  pointer-events: none;
}
.plot__err {
  position: absolute;
  left: 12px;
  top: 10px;
  padding: 6px 9px;
  border-radius: var(--r-xs);
  background: var(--danger-soft);
  color: var(--danger);
  font-size: 10px;
  max-width: 60%;
}
.plot__status {
  position: absolute;
  right: 10px;
  bottom: 6px;
  padding: 2px 7px;
  border-radius: 4px;
  background: rgba(255, 255, 255, 0.85);
  border: 1px solid var(--line-soft);
  font-size: 9.5px;
  color: var(--ink-500);
  pointer-events: none;
}
</style>
