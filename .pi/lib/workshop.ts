import { dirname, join } from "node:path";
import { isDirectory } from "./game-paths";
import { readVdf, type Vdf } from "./steam-vdf";

export function workshopItem(id: string, appId: string, content: string | null) {
  const manifestPath = content ? join(dirname(dirname(content)), "appworkshop_" + appId + ".acf") : null;
  const app = manifestPath ? readVdf(manifestPath)?.AppWorkshop as Vdf | undefined : undefined;
  const valid = app?.appid === appId ? app : undefined;
  const details = valid?.WorkshopItemDetails;
  const rows = valid?.WorkshopItemsInstalled;
  const detail = details && typeof details === "object" ? details[id] as Vdf | undefined : undefined;
  const install = rows && typeof rows === "object" ? rows[id] as Vdf | undefined : undefined;
  const path = content ? join(content, id) : null;
  const directoryExists = path !== null && isDirectory(path);
  const manifest = typeof install?.manifest === "string" && /^[1-9]\d*$/.test(install.manifest) ? install.manifest : null;
  const subscription = typeof detail?.subscribedby === "string" && /^[1-9]\d*$/.test(detail.subscribedby) ? "subscribed" : "unknown";
  const installation = manifest && directoryExists ? "installed" : rows && typeof rows === "object" && !install && !directoryExists ? "not-installed" : "unknown";
  return {
    id, subscription, installation, manifest, path, manifestPath,
    staged: content !== null && isDirectory(join(dirname(dirname(content)), "downloads", appId, id)),
  };
}
