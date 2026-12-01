import auth from "@/i18n/messages/auth.en"
import payments from "@/i18n/messages/payments.en"
import account from "@/i18n/messages/account.en"
import community from "@/i18n/messages/community.en"
import member from "@/i18n/messages/member.en"
import publicPages from "@/i18n/messages/publicPages.en"
import homeSidebar from "@/i18n/messages/homeSidebar.en"
import profilePublic from "@/i18n/messages/profilePublic.en"
import interactivePages from "@/i18n/messages/interactivePages.en"

const interactivePageCatalog = interactivePages as unknown as Record<string, string>

const messages = {
  common: {
    language: "Language",
    languageName: "English",
    save: "Save",
    cancel: "Cancel",
    loading: "Loading...",
    error: "The operation failed. Please try again.",
  },
  global: {
    header: {
      logoAlt: "Site logo",
      topNavigation: "Top app navigation",
      loadingUser: "Loading user information",
      profile: "Profile",
      level: "My level",
      points: "Points history",
      bill: "Billing",
      messages: "Messages",
      settings: "Settings",
      vip: "VIP",
      badges: "Badges",
      admin: "Admin",
      logout: "Sign out",
      register: "Sign up",
      login: "Sign in",
      openUserMenu: "Open user menu",
    },
    mobile: {
      switchNode: "Switch node",
      currentNode: "Current node",
      currentZone: "Current zone",
      browseNodes: "Browse zones and nodes",
      loginToCheckIn: "Sign in to check in",
      checkedInToday: "Checked in today",
      checkingIn: "Checking in...",
      checkInNow: "Check in now",
      checkInFailed: "Check-in failed",
      checkInFailedRetry: "Check-in failed. Please try again later.",
      checkInSucceeded: "Check-in successful",
      openNavigation: "Open mobile navigation",
      openSearch: "Open search",
      navigation: "Navigation",
      navigationDescription: "Quick access to posting, check-ins, apps, and node navigation.",
      nodesDescription: "Browse nodes by zone or search directly.",
      back: "Back",
      close: "Close",
      quickActions: "Quick actions",
      createPost: "Write a post",
      publishTopic: "Publish a new topic",
      loginToPost: "Sign in to write a post",
      checkIn: "Check in",
      appEntrances: "Apps",
      searchNodesPlaceholder: "Search zones or nodes...",
      noNodesFound: "No matching nodes found.",
      ungroupedNode: "Uncategorized node",
      current: "Current",
      search: "Search",
      externalSearch: "External search",
      searchDescription: "Search posts, nodes, and authors.",
      externalSearchDescription: "Site search is disabled. Enter a keyword to continue with an external search engine.",
      searchRedirectHint: "Enter a keyword to open the search results page.",
      externalSearchHint: "Enter a keyword to search this site with an external search engine.",
    },
    theme: {
      toggle: "Change theme",
      current: "Current",
      mode: "Theme mode",
      interfaceMode: "Interface mode",
      light: "Light",
      dark: "Dark",
      system: "System",
      presets: "Theme presets",
      fontSize: "Font size",
      currentLabel: "Current mode: {mode}; theme: {preset}",
    },
  },
  ...auth,
  payments,
  ...account,
  ...community,
  ...member,
  publicPages,
  ...homeSidebar,
  ...profilePublic,
  interactivePages: interactivePageCatalog,
}

export default messages
