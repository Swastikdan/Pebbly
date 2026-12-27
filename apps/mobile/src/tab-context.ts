import { Platform } from 'nitro-ui-core'
import { createContext, useContext } from 'react'

export const tabBarScale = Platform.OS === 'android' ? 1.1 : 1
export const tabBarHeight = Math.round(56 * tabBarScale)

export type AppTab = 'home' | 'libraries' | 'search' | 'settings'

export const TabSwitcherContext = createContext<{
  activeTab: AppTab
  showTab: (tab: AppTab) => void
}>({
  activeTab: 'home',
  showTab: () => {},
})

export function useTabSwitcher() {
  return useContext(TabSwitcherContext)
}
