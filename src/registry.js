const xahau = require('./xahau');
const { keyType, addressFromHostKey, decodeHostAddr, decodeTokenId, decodeDomain } = require('./decoder');

const GOVERNOR = 'rBvKgF3jSZWdJcwSsmoJspoXLLDVLDp6jg';
const HOOK_NAMESPACE = '01EAF09326B4911554384121FF56FA8FECC215FDDE2EC35D9E59F2C53EC665A0';
const CACHE_TTL_MS = 5 * 60 * 1000;

let cache = { hosts: null, fetchedAt: 0 };
let inflight = null;

async function fetchAllHosts() {
  // 1. Pull all namespace entries from governor account
  const entries = await xahau.getNamespaceEntries(GOVERNOR, HOOK_NAMESPACE);

  const hostAddrMap = {};  // address -> HOST_ADDR fields
  const tokenIdMap  = {};  // address -> TOKEN_ID fields

  for (const entry of entries) {
    if (entry.LedgerEntryType !== 'HookState') continue;
    const key  = entry.HookStateKey;
    const data = entry.HookStateData;
    if (!data) continue;

    const type = keyType(key);

    if (type === 'HOST_ADDR') {
      const address = addressFromHostKey(key);
      hostAddrMap[address] = decodeHostAddr(data);
    } else if (type === 'TOKEN_ID') {
      const decoded = decodeTokenId(data);
      if (decoded.address) tokenIdMap[decoded.address] = decoded;
    }
  }

  // 2. Merge HOST_ADDR + TOKEN_ID
  const addresses = Object.keys(hostAddrMap);

  // 3. Batch-fetch account_info for domain field
  const accountInfos = await xahau.batchAccountInfo(addresses, 50);

  // 4. Build final host objects
  const hosts = addresses.map((address) => {
    const addrData  = hostAddrMap[address];
    const tokenData = tokenIdMap[address] ?? {};
    const acctInfo  = accountInfos[address];

    return {
      address,
      domain:               decodeDomain(acctInfo?.Domain),
      countryCode:          addrData.countryCode,
      description:          addrData.description,
      version:              addrData.version,
      reputation:           addrData.reputation,
      leaseAmount:          addrData.leaseAmount,
      maxInstances:         addrData.maxInstances,
      activeInstances:      addrData.activeInstances,
      lastHeartbeatIndex:   addrData.lastHeartbeatIndex,
      registrationLedger:   addrData.registrationLedger,
      registrationTimestamp: addrData.registrationTimestamp,
      uriTokenId:           addrData.uriTokenId,
      transferFlag:         addrData.transferFlag,
      // Hardware (from TOKEN_ID state)
      cpuModelName:         tokenData.cpuModelName  ?? null,
      cpuCount:             tokenData.cpuCount       ?? null,
      cpuMHz:               tokenData.cpuMHz         ?? null,
      cpuMicrosec:          tokenData.cpuMicrosec    ?? null,
      ramMb:                tokenData.ramMb          ?? null,
      diskMb:               tokenData.diskMb         ?? null,
      email:                tokenData.email          ?? null,
      accumulatedReward:    tokenData.accumulatedReward ?? null,
    };
  });

  return hosts;
}

async function getHosts() {
  if (cache.hosts && Date.now() - cache.fetchedAt < CACHE_TTL_MS) {
    return cache.hosts;
  }

  // Deduplicate concurrent callers
  if (!inflight) {
    inflight = fetchAllHosts()
      .then((hosts) => {
        cache = { hosts, fetchedAt: Date.now() };
        return hosts;
      })
      .finally(() => { inflight = null; });
  }

  return inflight;
}

function getCacheAge() {
  return cache.fetchedAt ? Date.now() - cache.fetchedAt : null;
}

module.exports = { getHosts, getCacheAge };
