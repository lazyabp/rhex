import "server-only"

import {
  getCollectorProxyConfig,
  getServerCollectorProxyConfig,
  updateCollectorProxyConfigFromAdminInput,
  type CollectorProxyConfigData,
  type ServerCollectorProxyConfigData,
} from "@/lib/collector-proxy-config"

export type NetworkProxyConfigData = CollectorProxyConfigData
export type ServerNetworkProxyConfigData = ServerCollectorProxyConfigData

/**
 * The storage keys remain collector-scoped for backward compatibility; the
 * setting itself is now shared by every outbound feature that opts in.
 */
export const getNetworkProxyConfig = getCollectorProxyConfig
export const getServerNetworkProxyConfig = getServerCollectorProxyConfig
export const updateNetworkProxyConfigFromAdminInput = updateCollectorProxyConfigFromAdminInput
