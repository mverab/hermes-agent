"use strict";
var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// electron/media-protocol.ts
var media_protocol_exports = {};
__export(media_protocol_exports, {
  MEDIA_PROTOCOL: () => MEDIA_PROTOCOL,
  REMOTE_MEDIA_CHUNK_BYTES: () => REMOTE_MEDIA_CHUNK_BYTES,
  createMediaProtocolHandler: () => createMediaProtocolHandler,
  isStreamableMediaPath: () => isStreamableMediaPath,
  mediaProtocolDownloadName: () => mediaProtocolDownloadName,
  mediaRequestHeaders: () => mediaRequestHeaders,
  remoteMediaEndpoint: () => remoteMediaEndpoint
});
module.exports = __toCommonJS(media_protocol_exports);

// ../shared/src/file-url.ts
var DRIVE_PATH_RE = /^\/[a-z]:/i;
var ENCODED_DOT_SEGMENT_RE = /^(?:\.|%2e){1,2}$/i;
function encodesAnotherPath(path3, windows) {
  if (/%2f/i.test(path3) || windows && /%5c/i.test(path3)) {
    return true;
  }
  return path3.split(windows ? /[\\/]/ : "/").some((segment) => ENCODED_DOT_SEGMENT_RE.test(segment));
}
function fileUrlToNativePath(value) {
  try {
    const { hostname, pathname, protocol } = new URL(value);
    if (protocol !== "file:" || /%2f/i.test(pathname)) {
      return null;
    }
    const path3 = decodeURIComponent(pathname);
    const windows = Boolean(hostname) || DRIVE_PATH_RE.test(path3);
    if (encodesAnotherPath(path3, windows)) {
      return null;
    }
    if (!windows) {
      return path3;
    }
    if (/%5c/i.test(pathname)) {
      return null;
    }
    return (hostname ? `//${hostname}${path3}` : path3.slice(1)).replace(/\//g, "\\");
  } catch {
    return null;
  }
}
function isRootedPosixPath(path3) {
  return /^\/(?![\\/]|%2f|%5c)/i.test(path3);
}

// electron/api-transport.ts
var import_node_buffer = require("node:buffer");
var import_node_http = __toESM(require("node:http"), 1);
var import_node_https = __toESM(require("node:https"), 1);
var HTTP_JSON_AGENT = new import_node_http.default.Agent({ keepAlive: true, maxSockets: 50 });
var HTTPS_JSON_AGENT = new import_node_https.default.Agent({ keepAlive: true, maxSockets: 50 });
var HTTP_DOWNLOAD_AGENT = new import_node_http.default.Agent({ keepAlive: true, maxSockets: 8 });
var HTTPS_DOWNLOAD_AGENT = new import_node_https.default.Agent({ keepAlive: true, maxSockets: 8 });
function httpStatusError(statusCode, text, statusMessage) {
  const status = Number.isInteger(statusCode) && statusCode > 0 ? statusCode : 500;
  const detail = String(text || statusMessage || "");
  const error = new Error(`${status}: ${detail}`);
  error.statusCode = status;
  return error;
}
function readStatusCode(error) {
  return Number(error && typeof error === "object" ? error.statusCode : NaN);
}
var MAX_DECOMPRESSED_JSON_BYTES = import_node_buffer.constants.MAX_STRING_LENGTH;
var ConditionalJsonCache = class {
  entries = /* @__PURE__ */ new Map();
  maxEntries;
  maxEntryBytes;
  maxTotalBytes;
  totalBytes = 0;
  constructor({ maxEntries = 256, maxEntryBytes = 4 * 1024 * 1024, maxTotalBytes = 32 * 1024 * 1024 } = {}) {
    this.maxEntries = maxEntries;
    this.maxEntryBytes = maxEntryBytes;
    this.maxTotalBytes = maxTotalBytes;
  }
  key(scope, url) {
    return `${scope}\0${url}`;
  }
  get(scope, url) {
    const k = this.key(scope, url);
    const hit = this.entries.get(k);
    if (!hit) {
      return void 0;
    }
    this.entries.delete(k);
    this.entries.set(k, hit);
    return { body: hit.body, etag: hit.etag };
  }
  set(scope, url, etag, rawJson) {
    const cleanEtag = etag.trim();
    const bytes = Buffer.byteLength(rawJson, "utf8");
    if (!cleanEtag || bytes <= 0 || bytes > this.maxEntryBytes) {
      return;
    }
    const k = this.key(scope, url);
    const existing = this.entries.get(k);
    if (existing) {
      this.totalBytes -= existing.bytes;
      this.entries.delete(k);
    }
    this.entries.set(k, { body: rawJson, bytes, etag: cleanEtag });
    this.totalBytes += bytes;
    while (this.entries.size > this.maxEntries || this.totalBytes > this.maxTotalBytes) {
      const oldestKey = this.entries.keys().next().value;
      if (oldestKey === void 0) {
        break;
      }
      const oldest = this.entries.get(oldestKey);
      if (oldest) {
        this.totalBytes -= oldest.bytes;
      }
      this.entries.delete(oldestKey);
    }
  }
  touchResult(scope, url, newEtag, fallbackBody, fallbackEtag) {
    const k = this.key(scope, url);
    const hit = this.entries.get(k);
    const cleanEtag = newEtag?.trim() || "";
    if (hit) {
      if (fallbackEtag && hit.etag !== fallbackEtag) {
        return { status: "conflict" };
      }
      this.entries.delete(k);
      const updated = cleanEtag ? { ...hit, etag: cleanEtag } : hit;
      this.entries.set(k, updated);
      return { status: "hit", value: JSON.parse(updated.body) };
    }
    if (fallbackBody !== void 0) {
      const restoreEtag = cleanEtag || fallbackEtag || "";
      if (restoreEtag) {
        this.set(scope, url, restoreEtag, fallbackBody);
      }
      return { status: "hit", value: JSON.parse(fallbackBody) };
    }
    return { status: "miss" };
  }
  touch(scope, url, newEtag, fallbackBody, fallbackEtag) {
    const result = this.touchResult(scope, url, newEtag, fallbackBody, fallbackEtag);
    return result.status === "hit" ? result.value : void 0;
  }
  clear() {
    this.entries.clear();
    this.totalBytes = 0;
  }
};
var jsonConditionalCache = new ConditionalJsonCache();

// ../shared/src/portal-shell-flag.ts
var PORTAL_SHELL_RELEASE_ENABLED = true;

// electron/window-chrome.ts
var SHELL_CHOICE_KEY = "hermes.desktop.agentShell.v1";
function portalShellPreferred(values, enabled = PORTAL_SHELL_RELEASE_ENABLED) {
  return enabled && values?.[SHELL_CHOICE_KEY] !== "false";
}

// electron/shell-wording.ts
var portalShell = portalShellPreferred(null);

// electron/cloud-auth-errors.ts
function isCloudSignInRequired(error) {
  return Boolean(
    error && typeof error === "object" && error.cloudSignInRequired === true
  );
}

// electron/profile-routes.ts
var PROFILE_COLLECTION_ROUTES = {
  active: ["GET", "POST"],
  import: ["POST"],
  "projects/tree": ["GET"],
  sessions: ["GET"],
  "sessions/pull-requests": ["POST"],
  "sessions/sidebar": ["GET"]
};
function profileRouteSuffix(pathname) {
  const trimmed = pathname.replace(/\/+$/, "");
  return trimmed.startsWith("/api/profiles/") ? trimmed.slice("/api/profiles/".length) : "";
}
function profileCollectionRoute(pathname, method) {
  const suffix = profileRouteSuffix(pathname);
  if (!suffix || !Object.hasOwn(PROFILE_COLLECTION_ROUTES, suffix)) {
    return null;
  }
  return method === void 0 || PROFILE_COLLECTION_ROUTES[suffix].includes(method.toUpperCase()) ? suffix : null;
}

// electron/connection-config.ts
function isGatewayAuthRejection(error) {
  if (error && typeof error === "object" && error.needsOauthLogin === true) {
    return true;
  }
  const statusCode = readStatusCode(error);
  return statusCode === 401 || statusCode === 403;
}
function isUrlOverrideBackend(backend) {
  return backend.source === "profile" && backend.remoteKind !== "ssh" && !backend.launcher;
}

// electron/hardening.ts
var ATTACHMENT_UPLOAD_DEFAULT_MAX_BYTES = 256 * 1024 * 1024;
var TEXT_PREVIEW_SOURCE_MAX_BYTES = 64 * 1024 * 1024;
function isMissingFileError(error) {
  if (!error || typeof error !== "object") {
    return false;
  }
  const code = error.code;
  return code === "ENOENT" || code === "ENOTDIR";
}

// electron/local-gateway.ts
var import_node_crypto = __toESM(require("node:crypto"), 1);

// electron/relaunch-target.ts
var import_node_path = __toESM(require("node:path"), 1);
var posix = import_node_path.default.posix;

// electron/local-gateway.ts
var import_promises = __toESM(require("node:fs/promises"), 1);
var import_node_net = __toESM(require("node:net"), 1);
var import_node_path2 = __toESM(require("node:path"), 1);
function isLocalGatewayEndpoint(endpoint) {
  return Boolean(endpoint) && endpoint.transport === void 0;
}
function assertLocalGatewayAction(endpoint, action) {
  if (!isLocalGatewayEndpoint(endpoint)) {
    throw new Error(`Refused ${action}: the gateway endpoint is not on this machine`);
  }
}
var TICKET_BINDING_REJECTED = "PermissionError: bootstrap binding rejected";
var PYTHON_TICKET_BINDING_REJECTED = "ticket_binding_rejected";
var unservedProfileError = (home) => new Error(`The gateway does not serve profile '${import_node_path2.default.basename(home)}' (${home})`);
async function privateNode(file, kind) {
  const node = await import_promises.default.lstat(file);
  const valid = { directory: node.isDirectory(), home: node.isDirectory(), socket: node.isSocket(), file: node.isFile() }[kind];
  const uid = process.getuid?.();
  const quoted = shellQuote(file);
  if (!valid) {
    const found = node.isSymbolicLink() ? "a symlink" : node.isDirectory() ? "a directory" : node.isFile() ? "a regular file" : node.isSocket() ? "a socket" : "another file type";
    throw new Error(kind === "home" ? `Unsafe gateway control path: profile home ${quoted} is ${found}, not a directory: move it aside and recreate the profile` : `Unsafe gateway control path: ${quoted} should be a ${kind} but is ${found}: remove it, then run hermes gateway restart`);
  }
  if (node.uid !== uid) {
    throw new Error(`Unsafe gateway control path: ${quoted} is owned by uid ${node.uid}, not this user (uid ${uid}): run sudo chown ${uid} ${quoted}`);
  }
  if (kind === "home" && node.mode & 2) {
    throw new Error(`Unsafe gateway control path: profile home ${quoted} is writable by other users (mode ${(node.mode & 511).toString(8)}): run chmod o-w ${quoted}`);
  }
  if (kind !== "home" && node.mode & 63) {
    throw new Error(`Unsafe gateway control path: ${quoted} is accessible to other users (mode ${(node.mode & 511).toString(8)}): run chmod go-rwx ${quoted}`);
  }
  return kind === "home" && Boolean(node.mode & 16);
}
function shellQuote(file) {
  return `'${file.replace(/'/g, `'\\''`)}'`;
}
function scopedProfileOf(url, method) {
  const collection = profileCollectionRoute(url.pathname, method);
  if (collection === "sessions/sidebar") {
    return url.searchParams.get("recents_profile");
  }
  const segment = profileRouteSuffix(url.pathname).split("/", 1)[0];
  if (segment && !collection) {
    try {
      return decodeURIComponent(segment);
    } catch {
      return null;
    }
  }
  return url.searchParams.get("profile");
}
function routedGatewayEndpoint(endpoint, urlOrProfile, _launchHome, method) {
  assertLocalGatewayAction(endpoint, "local profile routing");
  const profile = (/^[a-z]+:\/\//.test(urlOrProfile) ? scopedProfileOf(new URL(urlOrProfile), method) : urlOrProfile)?.trim();
  if (!profile || profile === "current") {
    return endpoint;
  }
  const own = import_node_path2.default.basename(endpoint.profile_id);
  const ownName = import_node_path2.default.basename(import_node_path2.default.dirname(endpoint.profile_id)) === "profiles" ? own : "default";
  if (profile === ownName) {
    return endpoint;
  }
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(profile)) {
    throw new Error("Invalid profile route");
  }
  const root = import_node_path2.default.basename(import_node_path2.default.dirname(endpoint.profile_id)) === "profiles" ? import_node_path2.default.dirname(import_node_path2.default.dirname(endpoint.profile_id)) : endpoint.profile_id;
  const home = profile === "default" ? root : import_node_path2.default.join(root, "profiles", profile);
  return { ...endpoint, profile_id: home, control_home: endpoint.control_home || endpoint.profile_id };
}
async function routedTicketEndpoint(endpoint, urlOrProfile, launchHome, method) {
  assertLocalGatewayAction(endpoint, "local profile resolution");
  const routed = routedGatewayEndpoint(endpoint, urlOrProfile, launchHome, method);
  if (routed.profile_id === endpoint.profile_id || routed.profile_id === routed.control_home) {
    return routed;
  }
  const home = await reservedHome(routed.profile_id).catch((error) => {
    if (isMissingNodeError(error)) {
      throw new Error(`Profile '${import_node_path2.default.basename(routed.profile_id)}' does not exist: no directory at ${routed.profile_id}`);
    }
    throw error;
  });
  return { ...routed, profile_id: home };
}
function nativeGrantPurpose(url, method = "GET") {
  const verb = method.toUpperCase();
  const pathname = new URL(url).pathname.replace(/\/+$/, "");
  if (verb === "POST" && (pathname === "/api/profiles" || pathname === "/api/profiles/import")) {
    return "native-profile-create";
  }
  const suffix = profileRouteSuffix(pathname);
  if ((verb === "PATCH" || verb === "DELETE") && suffix && !suffix.includes("/") && !profileCollectionRoute(pathname, verb)) {
    return "native-profile-registry";
  }
  return "native-http";
}
function nativeGrantRoute(url, body, method) {
  if (scopedProfileOf(new URL(url), method)?.trim()) {
    return url;
  }
  const profile = body && typeof body === "object" && !Array.isArray(body) ? body.profile : void 0;
  return typeof profile === "string" && profile.trim() ? profile : url;
}
var remoteGatewayTickets = /* @__PURE__ */ new Map();
function remoteTicketsKey(baseUrl, endpoint) {
  return `${new URL(baseUrl).origin}
${endpoint.instance_id}`;
}
function isRemoteGatewayDescriptor(descriptor) {
  const candidate = descriptor;
  return Boolean(candidate?.gatewayEndpoint?.transport === "ssh" && typeof candidate.baseUrl === "string");
}
function remoteTicketsOf(descriptor) {
  const tickets = remoteGatewayTickets.get(remoteTicketsKey(descriptor.baseUrl, descriptor.gatewayEndpoint));
  if (!tickets) {
    throw new Error("Gateway ticket channel is closed");
  }
  return tickets;
}
function remoteTicketProfile(urlOrProfile, method) {
  const profile = (/^[a-z]+:\/\//.test(urlOrProfile) ? scopedProfileOf(new URL(urlOrProfile), method) : urlOrProfile)?.trim();
  if (!profile || profile === "current") {
    return null;
  }
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(profile)) {
    throw new Error("Invalid profile route");
  }
  return profile;
}
async function remoteGatewayHttpHeaders(descriptor, url, method = "GET", body) {
  if (new URL(url).origin !== new URL(descriptor.baseUrl).origin) {
    throw new Error("Native gateway HTTP origin mismatch");
  }
  const purpose = nativeGrantPurpose(url, method);
  return { "X-Hermes-Gateway-Ticket": await remoteTicketsOf(descriptor).mint(purpose, remoteTicketProfile(nativeGrantRoute(url, body, method), method)) };
}
async function nativeGatewayHttpHeaders(descriptor, url, launchHome = descriptor.gatewayEndpoint.profile_id, method = "GET", body) {
  if (isRemoteGatewayDescriptor(descriptor)) {
    return remoteGatewayHttpHeaders(descriptor, url, method, body);
  }
  assertLocalGatewayAction(descriptor.gatewayEndpoint, "local native HTTP headers");
  if (new URL(url).origin !== descriptor.gatewayEndpoint.api_origin || descriptor.baseUrl !== descriptor.gatewayEndpoint.api_origin) {
    throw new Error("Native gateway HTTP origin mismatch");
  }
  const purpose = nativeGrantPurpose(url, method);
  return { "X-Hermes-Gateway-Ticket": await mintLocalGatewayTicket(await routedTicketEndpoint(descriptor.gatewayEndpoint, nativeGrantRoute(url, body, method), launchHome, method), purpose) };
}
var pythonTicketClient;
async function mintThroughPython(client, endpoint, purpose) {
  try {
    return await client(endpoint, purpose);
  } catch (error) {
    if (error?.reason === PYTHON_TICKET_BINDING_REJECTED) {
      throw unservedProfileError(endpoint.profile_id);
    }
    throw error;
  }
}
async function mintGroupWritableHome(endpoint, purpose, homes) {
  if (!pythonTicketClient) {
    throw new Error(`Unsafe gateway control path: profile home is group-writable and this Desktop cannot verify the group is private: run chmod g-w ${homes.map(shellQuote).join(" ")}`);
  }
  try {
    return await mintThroughPython(pythonTicketClient, endpoint, purpose);
  } catch (error) {
    if (error?.reason !== "unsafe_control_permissions") {
      throw error;
    }
    const quoted = homes.map(shellQuote).join(" ");
    throw new Error(`Profile home is writable by a group other accounts share: run chmod g-w ${quoted}`);
  }
}
function isMissingNodeError(error) {
  const code = error?.code;
  return code === "ENOENT" || code === "ENOTDIR";
}
async function posixRealpath(dir) {
  const rest = dir.split("/").reverse();
  let resolved = dir.startsWith("/") ? "/" : process.cwd();
  let links = 0;
  while (rest.length) {
    const name = rest.pop();
    if (!name || name === ".") {
      continue;
    }
    if (name === "..") {
      resolved = resolved.slice(0, resolved.lastIndexOf("/")) || "/";
      continue;
    }
    const next = resolved === "/" ? `/${name}` : `${resolved}/${name}`;
    if (!(await import_promises.default.lstat(next)).isSymbolicLink()) {
      resolved = next;
      continue;
    }
    if (++links > 40) {
      throw Object.assign(new Error(`Too many levels of symbolic links: ${dir}`), { code: "ELOOP" });
    }
    const target = await import_promises.default.readlink(next);
    if (target.startsWith("/")) {
      resolved = "/";
    }
    rest.push(...target.split("/").reverse());
  }
  return resolved;
}
async function reservedHome(dir) {
  return process.platform === "win32" ? import_promises.default.realpath(dir) : posixRealpath(dir);
}
async function resolveControlSocket(home) {
  const socketPath = import_node_path2.default.join(home, "gateway.sock");
  try {
    await privateNode(socketPath, "socket");
  } catch (error) {
    if (error.code !== "ENOENT") {
      throw error;
    }
    const pointer = import_node_path2.default.join(home, "gateway.sock.path");
    await privateNode(pointer, "file");
    const target = (await import_promises.default.readFile(pointer, "utf8")).trim();
    const hash = import_node_crypto.default.createHash("sha256").update(home).digest("hex").slice(0, 16);
    if (!import_node_path2.default.isAbsolute(target) || import_node_path2.default.basename(import_node_path2.default.dirname(target)) !== `hermes-gw-${hash}` || import_node_path2.default.basename(target) !== "control.sock") {
      throw new Error("Invalid gateway control pointer");
    }
    await privateNode(import_node_path2.default.dirname(target), "directory");
    await privateNode(target, "socket");
    return target;
  }
  return socketPath;
}
function ticketScope(purpose) {
  return purpose === "interactive" ? { scope: "host" } : {};
}
async function mintLocalGatewayTicket(endpoint, purpose = "interactive") {
  assertLocalGatewayAction(endpoint, "a local control-socket ticket");
  if (process.platform === "win32") {
    if (!pythonTicketClient) {
      throw new Error("Gateway ticket client is not configured");
    }
    return mintThroughPython(pythonTicketClient, endpoint, purpose);
  }
  const home = endpoint.profile_id;
  const controlHome = endpoint.control_home || home;
  const groupWritable = [];
  for (const dir of /* @__PURE__ */ new Set([home, controlHome])) {
    if (await reservedHome(dir) !== dir) {
      throw new Error("Noncanonical gateway profile");
    }
    if (await privateNode(dir, "home")) {
      groupWritable.push(dir);
    }
  }
  if (groupWritable.length) {
    return mintGroupWritableHome(endpoint, purpose, groupWritable);
  }
  let socketPath;
  try {
    socketPath = await resolveControlSocket(controlHome);
  } catch (error) {
    if (isMissingNodeError(error)) {
      throw new Error("Gateway ticket control socket missing");
    }
    throw error;
  }
  return new Promise((resolve, reject) => {
    const socket = import_node_net.default.createConnection(socketPath);
    let buffer = "";
    const deadline = setTimeout(() => socket.destroy(new Error("Gateway ticket deadline")), 5e3);
    socket.on("error", () => reject(new Error("Gateway ticket bootstrap failed")));
    socket.on("close", () => {
      clearTimeout(deadline);
      reject(new Error("Gateway ticket connection closed"));
    });
    socket.on("connect", () => socket.write(JSON.stringify({ protocol: 1, id: 1, verb: "session-ticket", params: { profile_id: home, instance_id: endpoint.instance_id, purpose, ...ticketScope(purpose) } }) + "\n"));
    socket.on("data", (chunk) => {
      buffer += chunk.toString();
      if (buffer.length > 65536) {
        return socket.destroy(new Error("Oversized gateway ticket response"));
      }
      if (!buffer.includes("\n")) {
        return;
      }
      try {
        const reply = JSON.parse(buffer.split("\n")[0]);
        const grant = reply.result;
        if (reply.ok === false && reply.error === TICKET_BINDING_REJECTED) {
          reject(unservedProfileError(home));
        } else if (!reply.ok || reply.protocol !== 1 || reply.id !== 1 || grant?.instance_id !== endpoint.instance_id || grant?.profile_id !== home || typeof grant?.ticket !== "string") {
          throw new Error("Invalid gateway ticket");
        } else {
          resolve(grant.ticket);
        }
      } catch {
        reject(new Error("Invalid gateway ticket response"));
      }
      socket.destroy();
    });
  });
}

// electron/oauth-rest-request.ts
var import_node_async_hooks = require("node:async_hooks");

// electron/portal-oauth.ts
var MAX_RETRY_AFTER_SECONDS = 15 * 60;

// electron/native-access-token.ts
var NativeAuthChangedError = class extends Error {
  constructor() {
    super("Authentication changed while the request was in progress. Try again.");
  }
};

// electron/oauth-rest-request.ts
async function cookieFallback(request, nativeError) {
  if (nativeError instanceof NativeAuthChangedError || isCloudSignInRequired(nativeError)) {
    throw nativeError;
  }
  try {
    return await request();
  } catch (cookieError) {
    if (isGatewayAuthRejection(cookieError)) {
      throw nativeError;
    }
    throw cookieError;
  }
}
async function requestWithOauthFallback(baseUrl, deps) {
  let nativeAccessToken;
  try {
    nativeAccessToken = await deps.ensureNativeAccessToken(baseUrl);
  } catch (error) {
    return cookieFallback(deps.requestWithCookie, error);
  }
  return nativeAccessToken ? deps.requestWithBearer(nativeAccessToken) : deps.requestWithCookie();
}
var interactiveLoginAllowed = new import_node_async_hooks.AsyncLocalStorage();
var userWake = new import_node_async_hooks.AsyncLocalStorage();

// electron/media-protocol.ts
var STREAMABLE_MEDIA_EXTENSIONS = [
  ".avi",
  ".flac",
  ".m4a",
  ".mkv",
  ".mov",
  ".mp3",
  ".mp4",
  ".ogg",
  ".opus",
  ".wav",
  ".webm"
];
var FORWARDED_MEDIA_REQUEST_HEADERS = ["accept", "if-modified-since", "if-none-match", "if-range", "range"];
var ABSOLUTE_PATH_RE = /^(?:[a-z][a-z\d+.-]*:|[\\/~])/i;
var MEDIA_PROTOCOL = "hermes-media";
var REMOTE_MEDIA_CHUNK_BYTES = 2 * 1024 * 1024;
var OPEN_OR_CLOSED_RANGE_RE = /^bytes=(\d+)-(\d*)$/;
var CONTENT_RANGE_RE = /^bytes (\d+)-(\d+)\/(\d+)$/;
function parseMediaProtocolTarget(rawUrl) {
  const url = new URL(rawUrl);
  const mode = url.hostname;
  if (mode !== "remote" && mode !== "stream") {
    throw new Error("Unsupported media protocol target");
  }
  const filePath = decodeURIComponent(url.pathname.replace(/^\/+/, ""));
  if (!filePath) {
    throw new Error("Missing media path");
  }
  const connectionId = url.searchParams.get("connectionId")?.trim() || void 0;
  const profile = url.searchParams.get("profile")?.trim() || void 0;
  const sessionId = url.searchParams.get("sessionId")?.trim() || void 0;
  return { connectionId, filePath, mode, profile, sessionId };
}
function mediaProtocolDownloadName(rawUrl) {
  let target;
  try {
    if (new URL(rawUrl).protocol !== `${MEDIA_PROTOCOL}:`) {
      return null;
    }
    target = parseMediaProtocolTarget(rawUrl);
  } catch {
    return null;
  }
  return target.filePath.split(/[\\/]/).filter(Boolean).pop() || null;
}
function mediaFileUrlPath(fileUrl) {
  return fileUrlToNativePath(fileUrl.replace(/%(?![0-9a-f]{2})/gi, "%25"));
}
function nativeMediaPath(filePath) {
  return /^file:/i.test(filePath) ? mediaFileUrlPath(filePath) : filePath;
}
function isStreamableMediaPath(filePath) {
  const mediaPath = nativeMediaPath(filePath);
  if (mediaPath === null) {
    return false;
  }
  const lower = mediaPath.toLowerCase();
  return STREAMABLE_MEDIA_EXTENSIONS.some((extension) => lower.endsWith(extension));
}
function mediaRequestHeaders(source) {
  const forwarded = new Headers();
  for (const name of FORWARDED_MEDIA_REQUEST_HEADERS) {
    const value = source.get(name);
    if (value) {
      forwarded.set(name, value);
    }
  }
  return forwarded;
}
function remoteMediaEndpoint(baseUrl, filePath, profile, sessionId) {
  const normalizedBase = baseUrl.replace(/\/+$/, "");
  const url = new URL(`${normalizedBase}/api/files/stream`);
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error(`Unsupported Hermes backend URL protocol: ${url.protocol}`);
  }
  if (/^file:/i.test(filePath)) {
    const nativePath = mediaFileUrlPath(filePath);
    if (nativePath === null) {
      throw new Error("Invalid media file URL");
    }
    if (nativePath.startsWith("/")) {
      filePath = nativePath;
    }
  }
  url.searchParams.set("path", filePath);
  if (profile) {
    url.searchParams.set("profile", profile);
  }
  if (sessionId) {
    url.searchParams.set("session_id", sessionId);
  }
  return url.toString();
}
function clipEndpoints(connection, target) {
  const { filePath, sessionId } = target;
  const override = isUrlOverrideBackend(connection);
  const named = override || connection.mode !== "remote" || connection.sharedRemote || connection.sharedPrimary;
  const profile = named ? override && connection.remoteProfile || target.profile : void 0;
  const endpoint = (chat) => remoteMediaEndpoint(connection.baseUrl, filePath, profile, chat);
  const plain = endpoint(ABSOLUTE_PATH_RE.test(filePath) ? void 0 : sessionId);
  return sessionId ? [.../* @__PURE__ */ new Set([endpoint(sessionId), plain])] : [plain];
}
function isSandboxClip(target, nativePath, error) {
  return Boolean(target.sessionId && nativePath && isRootedPosixPath(nativePath) && isMissingFileError(error));
}
function servedRange(response, from, last) {
  const [start, end, size] = (CONTENT_RANGE_RE.exec(response.headers.get("content-range") ?? "") ?? []).slice(1).map(Number);
  return response.status === 206 && start === from && end >= from && end <= last && end < size ? { end, size } : null;
}
async function remoteMediaInChunks(requestedRange, fetchRange) {
  const requested = OPEN_OR_CLOSED_RANGE_RE.exec(requestedRange ?? "bytes=0-");
  if (!requested) {
    return await fetchRange(requestedRange);
  }
  const start = Number(requested[1]);
  let last = requested[2] ? Number(requested[2]) : Infinity;
  const chunkEnd = (from) => Math.min(last, from + REMOTE_MEDIA_CHUNK_BYTES - 1);
  const fetchChunk = (from) => fetchRange(`bytes=${from}-${chunkEnd(from)}`);
  const first = await fetchChunk(start);
  const served = servedRange(first, start, chunkEnd(start));
  if (!served) {
    return first;
  }
  const { size } = served;
  const headers = new Headers(first.headers);
  let next = start;
  last = Math.min(last, size - 1);
  headers.set("content-length", String(last - start + 1));
  if (requestedRange) {
    headers.set("content-range", `bytes ${start}-${last}/${size}`);
  } else {
    headers.delete("content-range");
  }
  const deliver = async (controller, response, end) => {
    controller.enqueue(new Uint8Array(await response.arrayBuffer()));
    next = end + 1;
    if (next > last) {
      controller.close();
    }
  };
  const body = new ReadableStream(
    {
      start: (controller) => deliver(controller, first, served.end),
      async pull(controller) {
        const response = await fetchChunk(next);
        const chunk = servedRange(response, next, chunkEnd(next));
        if (chunk?.size !== size) {
          await response.body?.cancel();
          throw new Error("Remote media range unavailable");
        }
        await deliver(controller, response, chunk.end);
      }
    },
    // Zero, so a chunk is fetched for a read and never ahead of one.
    { highWaterMark: 0 }
  );
  return new Response(body, { headers, status: requestedRange ? 206 : 200 });
}
async function fetchFromGateway(dependencies, connection, endpoint, headers, method) {
  for (const [name, value] of Object.entries(connection.headers ?? {})) {
    if (!headers.has(name)) {
      headers.set(name, value);
    }
  }
  if (connection.authMode === "oauth") {
    return await requestWithOauthFallback(connection.baseUrl, {
      ensureNativeAccessToken: dependencies.ensureRemoteBearer,
      requestWithBearer: (bearer) => {
        headers.set("authorization", `Bearer ${bearer}`);
        return dependencies.fetchRemote(endpoint, headers, method);
      },
      requestWithCookie: async () => {
        const response = await dependencies.fetchRemoteWithCookies(endpoint, headers, method);
        if (response.status === 401 || response.status === 403) {
          await response.body?.cancel();
          throw httpStatusError(response.status, "Remote media authentication unavailable");
        }
        return response;
      }
    });
  }
  if (connection.gatewayEndpoint) {
    const nativeHeaders = await nativeGatewayHttpHeaders(
      { baseUrl: connection.baseUrl, gatewayEndpoint: connection.gatewayEndpoint },
      endpoint,
      void 0,
      method
    );
    for (const [name, value] of Object.entries(nativeHeaders)) {
      headers.set(name, value);
    }
    return await dependencies.fetchRemote(endpoint, headers, method);
  }
  if (!connection.token) {
    return new Response("Remote media authentication unavailable", { status: 401 });
  }
  headers.set("x-hermes-session-token", connection.token);
  return await dependencies.fetchRemote(endpoint, headers, method);
}
function clipFetcher(dependencies, connection, target, forwarded, method) {
  let endpoints = clipEndpoints(connection, target);
  return async function fetchClip(range) {
    const [endpoint, ...others] = endpoints;
    const headers = new Headers(forwarded);
    if (range) {
      headers.set("range", range);
    }
    const response = await fetchFromGateway(dependencies, connection, endpoint, headers, method);
    if (response.status === 404 && others.length > 0) {
      await response.body?.cancel();
      endpoints = others;
      return await fetchClip(range);
    }
    endpoints = [endpoint];
    return response;
  };
}
function createMediaProtocolHandler(dependencies) {
  return async (request) => {
    if (request.method !== "GET" && request.method !== "HEAD") {
      return new Response("Method not allowed", {
        headers: { allow: "GET, HEAD" },
        status: 405
      });
    }
    const method = request.method;
    let target;
    try {
      target = parseMediaProtocolTarget(request.url);
    } catch {
      return new Response("Media not found", { status: 404 });
    }
    if (!isStreamableMediaPath(target.filePath)) {
      return new Response("Unsupported media type", { status: 415 });
    }
    const headers = mediaRequestHeaders(request.headers);
    const nativePath = nativeMediaPath(target.filePath);
    const streamLocal = async () => {
      try {
        const resolvedPath = await dependencies.resolveLocalFile(nativePath ?? "");
        if (!isStreamableMediaPath(resolvedPath)) {
          return new Response("Unsupported media type", { status: 415 });
        }
        return await dependencies.fetchLocal(resolvedPath, headers, method);
      } catch (error) {
        return isSandboxClip(target, nativePath, error) ? null : new Response("Media not found", { status: 404 });
      }
    };
    const local = target.mode === "stream" ? await streamLocal() : null;
    if (local) {
      return local;
    }
    try {
      const connection = await dependencies.resolveRemoteConnection({
        connectionId: target.connectionId,
        profile: target.profile
      });
      if (connection.mode !== "remote" && target.mode !== "stream") {
        const response = await streamLocal();
        if (response) {
          return response;
        }
      }
      const fetchClip = clipFetcher(dependencies, connection, target, headers, method);
      return method === "HEAD" ? await fetchClip(null) : await remoteMediaInChunks(headers.get("range"), fetchClip);
    } catch (error) {
      const status = readStatusCode(error);
      return new Response("Remote media unavailable", { status: status === 401 || status === 403 ? status : 502 });
    }
  };
}
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  MEDIA_PROTOCOL,
  REMOTE_MEDIA_CHUNK_BYTES,
  createMediaProtocolHandler,
  isStreamableMediaPath,
  mediaProtocolDownloadName,
  mediaRequestHeaders,
  remoteMediaEndpoint
});
