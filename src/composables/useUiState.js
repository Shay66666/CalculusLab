import { reactive } from 'vue'

/**
 * 全局 UI 状态（跨组件共享的轻量状态，不用 Pinia）
 */
const state = reactive({
  sidebarOpen: false,
  focusMode: false,
  /** 演示模式下右侧参数抽屉是否展开（默认收起，把画面留给图像） */
  focusPanel: false
})

let fullscreenBound = false

function bindFullscreenListener() {
  if (fullscreenBound || typeof document === 'undefined') return
  fullscreenBound = true
  document.addEventListener('fullscreenchange', () => {
    // 用户按 Esc 退出全屏时，同步关闭专注模式
    if (!document.fullscreenElement && state.focusMode) {
      state.focusMode = false
      state.focusPanel = false
    }
  })
}

function toggleSidebar() {
  state.sidebarOpen = !state.sidebarOpen
}

function closeSidebar() {
  state.sidebarOpen = false
}

function toggleFocusPanel() {
  state.focusPanel = !state.focusPanel
}

function closeFocusPanel() {
  state.focusPanel = false
}

/**
 * 专注/演示模式：隐藏左右面板，让画布铺满。
 * 若浏览器允许，同时进入系统全屏；被拒绝时仅使用 CSS 模式，不影响功能。
 *
 * 参数面板在演示模式下改为右侧抽屉，需要时按需拉出，
 * 避免投影时既挡住图像、又无法现场调参数。
 */
async function toggleFocus() {
  bindFullscreenListener()
  state.focusMode = !state.focusMode
  if (!state.focusMode) state.focusPanel = false
  try {
    if (state.focusMode) {
      if (!document.fullscreenElement) await document.documentElement.requestFullscreen()
    } else if (document.fullscreenElement) {
      await document.exitFullscreen()
    }
  } catch {
    /* 用户或浏览器拒绝全屏请求：保留 CSS 专注模式即可 */
  }
}

export function useUiState() {
  return {
    state,
    toggleSidebar,
    closeSidebar,
    toggleFocus,
    toggleFocusPanel,
    closeFocusPanel
  }
}
