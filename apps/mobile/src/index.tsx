import { Appearance, registerApp } from 'nitro-ui-renderer'
import { App } from '@/App'

// Flux ships a single dark appearance; ignore any saved system/light choice.
Appearance.setColorScheme('dark')

registerApp(App)
