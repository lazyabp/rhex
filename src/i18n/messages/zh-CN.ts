import auth from "@/i18n/messages/auth.zh-CN"
import payments from "@/i18n/messages/payments.zh-CN"
import account from "@/i18n/messages/account.zh-CN"
import community from "@/i18n/messages/community.zh-CN"
import member from "@/i18n/messages/member.zh-CN"
import publicPages from "@/i18n/messages/publicPages.zh-CN"
import homeSidebar from "@/i18n/messages/homeSidebar.zh-CN"
import profilePublic from "@/i18n/messages/profilePublic.zh-CN"
import interactivePages from "@/i18n/messages/interactivePages.zh-CN"

const interactivePageCatalog = interactivePages as unknown as Record<string, string>

const messages = {
  common: {
    language: "语言",
    languageName: "简体中文",
    save: "保存",
    cancel: "取消",
    loading: "加载中...",
    error: "操作失败，请重试。",
  },
  global: {
    header: {
      logoAlt: "站点 Logo",
      topNavigation: "顶部应用导航",
      loadingUser: "正在加载用户信息",
      profile: "个人主页",
      level: "我的等级",
      points: "积分明细",
      bill: "账单",
      messages: "私信",
      settings: "设置",
      vip: "VIP",
      badges: "勋章",
      admin: "后台",
      logout: "退出",
      register: "注册",
      login: "登录",
      openUserMenu: "打开用户菜单",
    },
    mobile: {
      switchNode: "切换节点",
      currentNode: "当前节点",
      currentZone: "当前分区",
      browseNodes: "浏览分区与节点",
      loginToCheckIn: "登录后签到",
      checkedInToday: "今日已签到",
      checkingIn: "签到中...",
      checkInNow: "立即签到",
      checkInFailed: "签到失败",
      checkInFailedRetry: "签到失败，请稍后再试",
      checkInSucceeded: "签到成功",
      openNavigation: "打开移动导航",
      openSearch: "打开搜索",
      navigation: "导航",
      navigationDescription: "快捷访问发帖、签到、应用入口和节点导航。",
      nodesDescription: "按分区浏览节点，也可以直接搜索。",
      back: "返回",
      close: "关闭",
      quickActions: "快捷操作",
      createPost: "发帖",
      publishTopic: "发布新的主题内容",
      loginToPost: "登录后即可发帖",
      checkIn: "签到",
      appEntrances: "应用入口",
      searchNodesPlaceholder: "搜索分区或节点...",
      noNodesFound: "没找到匹配的节点。",
      ungroupedNode: "未分区节点",
      current: "当前",
      search: "搜索",
      externalSearch: "外部搜索",
      searchDescription: "搜索帖子、节点与作者内容。",
      externalSearchDescription: "站内搜索已关闭，输入关键词后可继续使用外部搜索引擎查找本站内容。",
      searchRedirectHint: "输入关键词后会跳转到搜索结果页。",
      externalSearchHint: "输入关键词后，可继续使用外部搜索引擎搜索本站内容。",
    },
    theme: {
      toggle: "切换主题",
      current: "当前",
      mode: "主题模式",
      interfaceMode: "界面模式",
      light: "白天模式",
      dark: "黑夜模式",
      system: "跟随系统",
      presets: "主题预设",
      fontSize: "字号预设",
      currentLabel: "当前模式：{mode}；主题：{preset}",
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
