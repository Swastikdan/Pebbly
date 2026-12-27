import { createContext, useContext } from 'react'

/**
 * Lets any sheet ask the floating tab dock to step out of its way. The returned
 * function unregisters the sheet and is safe to call from an effect cleanup.
 */
export const SheetDockContext = createContext<{ registerSheet: () => () => void }>({
  registerSheet: () => () => {},
})

export function useSheetDock() {
  return useContext(SheetDockContext)
}
