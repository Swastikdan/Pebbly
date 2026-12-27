import { PebblyToolsScreen } from '@/screens/PebblyToolsScreen'
import { QueryClientProvider } from '@tanstack/react-query'
import { createStackNavigator, NavigationContainer } from 'nitro-ui-navigation'
import { View } from 'nitro-ui-renderer'
import { Component, useEffect, type ErrorInfo, type PropsWithChildren } from 'react'
import type { RootStackParamList } from '@/navigation'
import { getMetadataPreferences } from '@/online'
import { hydrateQueryCache, queryClient } from '@/query'
import { PrimaryButton } from '@/components/Buttons'
import { withPageEnter } from '@/components/PageTransition'
import { MotionProvider } from '@/components/Shimmer'
import { Text } from '@/components/Text'
import { DownloadsScreen } from '@/screens/DownloadsScreen'
import { BrowseScreen } from '@/screens/BrowseScreen'
import { CalendarScreen } from '@/screens/CalendarScreen'
import { CollectionScreen, CollectionsScreen } from '@/screens/CollectionsScreen'
import { CustomCollectionScreen } from '@/screens/CustomCollectionScreen'
import { LibraryRecoveryScreen } from '@/screens/LibraryRecoveryScreen'
import { IdentifyTitleScreen } from '@/screens/IdentifyTitleScreen'
import { OnboardingScreen } from '@/screens/OnboardingScreen'
import { PlayerScreen } from '@/screens/PlayerScreen'
import { ServerConnectScreen } from '@/screens/ServerConnectScreen'
import { SettingsPageScreen } from '@/screens/SettingsPageScreen'
import { StorageScreen } from '@/screens/StorageScreen'
import { TabsScreen } from '@/screens/TabsScreen'
import { TitleScreen } from '@/screens/TitleScreen'
import { AppProvider, useApp } from '@/state'
import { useColors } from '@/theme'

const Stack = createStackNavigator<RootStackParamList>()

const PushedPebblyScreen = withPageEnter(PebblyToolsScreen)
const PushedTitleScreen = withPageEnter(TitleScreen)
const PushedCollectionsScreen = withPageEnter(CollectionsScreen)
const PushedCollectionScreen = withPageEnter(CollectionScreen)
const PushedCustomCollectionScreen = withPageEnter(CustomCollectionScreen)
const PushedCalendarScreen = withPageEnter(CalendarScreen)
const PushedStorageScreen = withPageEnter(StorageScreen)
const PushedLibraryRecoveryScreen = withPageEnter(LibraryRecoveryScreen)
const PushedIdentifyTitleScreen = withPageEnter(IdentifyTitleScreen)
const PushedServerConnectScreen = withPageEnter(ServerConnectScreen)
const PushedBrowseScreen = withPageEnter(BrowseScreen)
const PushedSettingsPageScreen = withPageEnter(SettingsPageScreen)

function StartupFailure({ retry }: { retry: () => void }) {
  const colors = useColors()
  return (
    <View
      layout={{ flex: 1, justifyContent: 'center', padding: 24, gap: 16 }}
      style={{ background: colors.canvas }}
    >
      <Text weight="bold" fontSize={24}>
        Flux could not open
      </Text>
      <PrimaryButton label="Retry" onPress={retry} />
    </View>
  )
}

class StartupBoundary extends Component<PropsWithChildren, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  componentDidCatch(error: Error, { componentStack }: ErrorInfo) {
    console.error('Flux render failed', error, componentStack)
  }

  render() {
    return this.state.failed ? (
      <StartupFailure retry={() => this.setState({ failed: false })} />
    ) : (
      this.props.children
    )
  }
}

function Root() {
  const { preferences } = useApp()
  return (
    <NavigationContainer>
      <Stack.Navigator
        initialRouteName={preferences.onboardingCompleted ? 'Tabs' : 'Onboarding'}
        screenOptions={{ headerShown: false }}
      >
        <Stack.Screen name="Onboarding" component={OnboardingScreen} />
        <Stack.Screen name="Tabs" component={TabsScreen} />
        <Stack.Screen name="Pebbly" component={PushedPebblyScreen} />
        <Stack.Screen name="Title" component={PushedTitleScreen} />
        <Stack.Screen name="Player" component={PlayerScreen} />
        <Stack.Screen name="Collections" component={PushedCollectionsScreen} />
        <Stack.Screen name="Collection" component={PushedCollectionScreen} />
        <Stack.Screen name="CustomCollection" component={PushedCustomCollectionScreen} />
        <Stack.Screen name="Calendar" component={PushedCalendarScreen} />
        <Stack.Screen name="Downloads" component={DownloadsScreen} />
        <Stack.Screen name="Storage" component={PushedStorageScreen} />
        <Stack.Screen name="LibraryRecovery" component={PushedLibraryRecoveryScreen} />
        <Stack.Screen name="IdentifyTitle" component={PushedIdentifyTitleScreen} />
        <Stack.Screen name="ServerConnect" component={PushedServerConnectScreen} />
        <Stack.Screen name="Browse" component={PushedBrowseScreen} />
        <Stack.Screen name="SettingsPage" component={PushedSettingsPageScreen} />
      </Stack.Navigator>
    </NavigationContainer>
  )
}

export function App() {
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined
    const frame = requestAnimationFrame(() => {
      timer = setTimeout(() => {
        const { language, region } = getMetadataPreferences()
        hydrateQueryCache(language, region)
      }, 0)
    })
    return () => {
      cancelAnimationFrame(frame)
      clearTimeout(timer)
    }
  }, [])

  return (
    <QueryClientProvider client={queryClient}>
      <StartupBoundary>
        <MotionProvider>
          <AppProvider>
            <Root />
          </AppProvider>
        </MotionProvider>
      </StartupBoundary>
    </QueryClientProvider>
  )
}
