/**
 * 实验组件的异步加载。
 *
 * `timeout` 是**加载组件的超时**，不是「页面渲染超时」。线上（GitHub Pages）
 * 首次进入三维实验要下载 plotly 的 4.7 MB chunk，实测约 15 s；原先的 20 s
 * 在慢网络下会触发 "Async component timed out"，页面卡在「正在加载三维绘图…」。
 * 所以统一放宽到 60 s —— 它只是兜底，正常情况远用不到。
 */
import { defineAsyncComponent } from 'vue'

/**
 * 实验模块注册表
 * ------------------------------------------------------------
 * 只有真正实现了的实验才在这里登记；
 * 规划中的实验由 curriculum.js 的 status 标记，不在此处出现，
 * 从而保证「不会出现点了却什么都没有」的假功能。
 */
const experimentModules = {
  'function-plotter': defineAsyncComponent({
    loader: () => import('./function-plotter/FunctionPlotter.vue'),
    delay: 120,
    timeout: 60000
  }),
  riemann: defineAsyncComponent({
    loader: () => import('./riemann/RiemannSum.vue'),
    delay: 120,
    timeout: 60000
  }),
  accumulation: defineAsyncComponent({
    loader: () => import('./accumulation/AccumulationSum.vue'),
    delay: 120,
    timeout: 60000
  }),
  'derivative-definition': defineAsyncComponent({
    loader: () => import('./derivative/DerivativeLab.vue'),
    delay: 120,
    timeout: 60000
  }),
  kinematics: defineAsyncComponent({
    loader: () => import('./kinematics/KinematicsLab.vue'),
    delay: 120,
    timeout: 60000
  }),
  'optimization-model': defineAsyncComponent({
    loader: () => import('./optimization/OptimizationLab.vue'),
    delay: 120,
    timeout: 60000
  }),
  'related-rates': defineAsyncComponent({
    loader: () => import('./related-rates/RelatedRatesLab.vue'),
    delay: 120,
    timeout: 60000
  }),
  'accumulated-quantity': defineAsyncComponent({
    loader: () => import('./accumulated-quantity/AccumulatedLab.vue'),
    delay: 120,
    timeout: 60000
  }),
  projectile: defineAsyncComponent({
    loader: () => import('./projectile/ProjectileLab.vue'),
    delay: 120,
    timeout: 60000
  }),
  'sequence-limit': defineAsyncComponent({
    loader: () => import('./sequence-limit/SequenceLimitLab.vue'),
    delay: 120,
    timeout: 60000
  }),
  'one-sided-limit': defineAsyncComponent({
    loader: () => import('./one-sided-limit/FunctionLimitLab.vue'),
    delay: 120,
    timeout: 60000
  }),
  infinitesimal: defineAsyncComponent({
    loader: () => import('./infinitesimal/InfinitesimalLab.vue'),
    delay: 120,
    timeout: 60000
  }),
  continuity: defineAsyncComponent({
    loader: () => import('./continuity/ContinuityLab.vue'),
    delay: 120,
    timeout: 60000
  }),
  'derivative-graph': defineAsyncComponent({
    loader: () => import('./derivative-graph/DerivativeGraphLab.vue'),
    delay: 120,
    timeout: 60000
  }),
  taylor: defineAsyncComponent({
    loader: () => import('./taylor/TaylorLab.vue'),
    delay: 120,
    timeout: 60000
  }),
  mvt: defineAsyncComponent({
    loader: () => import('./mvt/MvtLab.vue'),
    delay: 120,
    timeout: 60000
  }),
  monotonicity: defineAsyncComponent({
    loader: () => import('./monotonicity/MonotoneLab.vue'),
    delay: 120,
    timeout: 60000
  }),
  concavity: defineAsyncComponent({
    loader: () => import('./concavity/ConcavityLab.vue'),
    delay: 120,
    timeout: 60000
  }),
  lhopital: defineAsyncComponent({
    loader: () => import('./lhopital/LhopitalLab.vue'),
    delay: 120,
    timeout: 60000
  }),
  antiderivative: defineAsyncComponent({
    loader: () => import('./antiderivative/AntiderivativeLab.vue'),
    delay: 120,
    timeout: 60000
  }),
  substitution: defineAsyncComponent({
    loader: () => import('./substitution/SubstitutionLab.vue'),
    delay: 120,
    timeout: 60000
  }),
  'solid-of-revolution': defineAsyncComponent({
    loader: () => import('./solid-of-revolution/SolidLab.vue'),
    delay: 120,
    timeout: 60000
  }),
  'arc-length': defineAsyncComponent({
    loader: () => import('./arc-length/ArcLengthLab.vue'),
    delay: 120,
    timeout: 60000
  }),
  'power-series': defineAsyncComponent({
    loader: () => import('./power-series/PowerSeriesLab.vue'),
    delay: 120,
    timeout: 60000
  }),
  fourier: defineAsyncComponent({
    loader: () => import('./fourier/FourierLab.vue'),
    delay: 120,
    timeout: 60000
  }),
  'direction-field': defineAsyncComponent({
    loader: () => import('./direction-field/DirectionFieldLab.vue'),
    delay: 120,
    timeout: 60000
  }),
  'euler-method': defineAsyncComponent({
    loader: () => import('./euler-method/EulerLab.vue'),
    delay: 120,
    timeout: 60000
  }),
  'surface-contour': defineAsyncComponent({
    loader: () => import('./surface-contour/SurfaceContourLab.vue'),
    delay: 120,
    timeout: 60000
  }),
  'partial-derivative': defineAsyncComponent({
    loader: () => import('./partial-derivative/PartialDerivativeLab.vue'),
    delay: 120,
    timeout: 60000
  }),
  'double-integral': defineAsyncComponent({
    loader: () => import('./double-integral/DoubleIntegralLab.vue'),
    delay: 120,
    timeout: 60000
  })
}

export function getExperimentModule(slug) {
  return experimentModules[slug] ?? null
}

export function hasExperiment(slug) {
  return Object.prototype.hasOwnProperty.call(experimentModules, slug)
}
