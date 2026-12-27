import { registerView, viewPropsSetters, type SharedViewProps } from 'nitro-ui-renderer'
import type { FluxVideo } from './FluxVideo.nitro'

interface FluxVideoHostProps extends SharedViewProps {
  video: FluxVideo
}

declare module 'nitro-ui-renderer' {
  interface ViewDefinitionMap {
    FluxVideo: { view: FluxVideo; props: FluxVideoHostProps }
  }
}

/** Mounts the native player surface created with `new FluxVideo()`. */
export const FluxVideoHost = registerView('FluxVideo', (props) => props.video, viewPropsSetters)
