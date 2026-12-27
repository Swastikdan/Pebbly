export type SettingsPage =
  | 'playback'
  | 'family'
  | 'hidden'
  | 'folders'
  | 'metadata'
  | 'pebbly'
  | 'report'
  | 'scan'
  | 'device'
  | 'licenses'
  | 'about'

export type BrowseKey =
  'movies' | 'shows' | 'trending' | 'popular' | 'top-rated' | 'airing' | 'new' | 'continue' | 'next'

export type PebblyPage =
  | 'transfer'
  | 'hub'
  | 'discover'
  | 'history'
  | 'alerts'
  | 'calendar'
  | 'insights'
  | 'activity'
  | 'backups'
  | 'preferences'
  | 'taste'
  | 'collection'
  | 'catalog'
export type RootStackParamList = {
  Pebbly: { page: PebblyPage; id?: string }
  Onboarding: undefined
  Tabs: undefined
  Title: { id: string }
  Player: { id: string; season?: number; episode?: number; offline?: { uri: string; name: string } }
  Downloads: undefined
  Collections: undefined
  Collection: { id: string }
  CustomCollection: { id?: string; create?: boolean; add?: string }
  Calendar: undefined
  Storage: undefined
  LibraryRecovery: undefined
  IdentifyTitle: { id: string }
  ServerConnect: undefined
  Browse: { key: BrowseKey }
  SettingsPage: { page: SettingsPage; returnOnSync?: boolean }
}
