// Discord-Style 64-Bit Bitfield RBAC Engine (`BigInt` masks)
// Evaluates guild roles and per-channel `allow` / `deny` overrides in O(R + O) bitwise CPU operations
// without exploding database tables into thousands of boolean permission columns.

import { HTTP_STATUS } from "../../config/constants.js";
import { AppError } from "../../shared/middleware/errorHandler.js";

/** @type {Record<string, bigint>} */
export const PERMISSIONS = {
  VIEW_CHANNEL: 1n << 0n, // 1
  SEND_MESSAGES: 1n << 1n, // 2
  EMBED_LINKS: 1n << 2n, // 4
  ATTACH_FILES: 1n << 3n, // 8
  ADD_REACTIONS: 1n << 4n, // 16
  SPEAK: 1n << 5n, // 32
  STREAM: 1n << 6n, // 64
  MANAGE_MESSAGES: 1n << 7n, // 128
  MANAGE_CHANNELS: 1n << 8n, // 256
  CREATE_INVITE: 1n << 9n, // 512
  ADMINISTRATOR: 1n << 30n, // Implicitly grants every permission
};

/** Combined bitmask representing full guild + channel control. */
export const ALL_PERMISSIONS = Object.values(PERMISSIONS).reduce(
  (acc, flag) => acc | flag,
  0n
);

/** Default permission presets seeded for every newly created guild. */
export const ROLE_PRESETS = {
  EVERYONE:
    PERMISSIONS.VIEW_CHANNEL |
    PERMISSIONS.SEND_MESSAGES |
    PERMISSIONS.EMBED_LINKS |
    PERMISSIONS.ATTACH_FILES |
    PERMISSIONS.ADD_REACTIONS |
    PERMISSIONS.SPEAK |
    PERMISSIONS.STREAM |
    PERMISSIONS.CREATE_INVITE,
  MODERATOR:
    PERMISSIONS.VIEW_CHANNEL |
    PERMISSIONS.SEND_MESSAGES |
    PERMISSIONS.EMBED_LINKS |
    PERMISSIONS.ATTACH_FILES |
    PERMISSIONS.ADD_REACTIONS |
    PERMISSIONS.SPEAK |
    PERMISSIONS.STREAM |
    PERMISSIONS.CREATE_INVITE |
    PERMISSIONS.MANAGE_MESSAGES |
    PERMISSIONS.MANAGE_CHANNELS,
  ADMIN: ALL_PERMISSIONS,
};

/**
 * Parses a permission bitmask stored as `bigint`, decimal string, or number into a safe `bigint`.
 * Decimal string encoding prevents IEEE-754 53-bit precision loss in JSON/MongoDB.
 *
 * @param {bigint | string | number | null | undefined} value
 * @returns {bigint}
 */
export const parsePermissions = (value) => {
  if (typeof value === "bigint") return value;
  if (typeof value === "number" && Number.isFinite(value)) {
    return BigInt(Math.trunc(value));
  }
  if (typeof value === "string" && /^\d+$/.test(value.trim())) {
    return BigInt(value.trim());
  }
  return 0n;
};

/**
 * Serializes a `bigint` permission mask as a base-10 string for MongoDB/JSON transport.
 *
 * @param {bigint} mask
 * @returns {string}
 */
export const serializePermissions = (mask) => parsePermissions(mask).toString();

/**
 * Evaluates effective permissions for a member inside a guild + optional channel context:
 * 1) Guild owner or `ADMINISTRATOR` role bypasses all checks (`ALL_PERMISSIONS`).
 * 2) Unions (`|=`) base bitmasks across all roles held by the member (always including `@everyone`).
 * 3) Applies `@everyone` channel overwrite (`& ~deny`, `| allow`) first, then role-specific overwrites.
 *
 * @param {object} params
 * @param {boolean} [params.isOwner=false] - Whether caller is guild owner.
 * @param {string[]} [params.memberRoleKeys=[]] - Role keys assigned to the member.
 * @param {Array<{ key: string, permissions: string | bigint | number }>} [params.guildRoles=[]] - Guild role definitions.
 * @param {Array<{ roleKey: string, allow?: string | bigint | number, deny?: string | bigint | number }>} [params.channelOverwrites=[]] - Channel-level RBAC overrides.
 * @returns {bigint} Resolved 64-bit permission bitmask.
 */
export const computeEffectivePermissions = ({
  isOwner = false,
  memberRoleKeys = [],
  guildRoles = [],
  channelOverwrites = [],
} = {}) => {
  if (isOwner) {
    return ALL_PERMISSIONS;
  }

  const effectiveRoles = new Set(["everyone", ...memberRoleKeys]);
  const roleMap = new Map(
    guildRoles.map((r) => [r.key, parsePermissions(r.permissions)])
  );

  let baseMask = 0n;
  for (const roleKey of effectiveRoles) {
    baseMask |= roleMap.get(roleKey) || 0n;
  }

  if ((baseMask & PERMISSIONS.ADMINISTRATOR) === PERMISSIONS.ADMINISTRATOR) {
    return ALL_PERMISSIONS;
  }

  let resolved = baseMask;
  const overwriteMap = new Map(channelOverwrites.map((o) => [o.roleKey, o]));

  // Layer 1: Apply @everyone overwrite first so specific roles can re-grant denied bits
  const everyoneOverwrite = overwriteMap.get("everyone");
  if (everyoneOverwrite) {
    resolved &= ~parsePermissions(everyoneOverwrite.deny);
    resolved |= parsePermissions(everyoneOverwrite.allow);
  }

  // Layer 2: Union role-specific channel allows/denies across member roles
  let roleAllow = 0n;
  let roleDeny = 0n;
  for (const roleKey of effectiveRoles) {
    if (roleKey === "everyone") continue;
    const ow = overwriteMap.get(roleKey);
    if (ow) {
      roleAllow |= parsePermissions(ow.allow);
      roleDeny |= parsePermissions(ow.deny);
    }
  }

  resolved &= ~roleDeny;
  resolved |= roleAllow;

  return resolved;
};

/**
 * Checks whether `effectiveMask` grants `requiredFlag` (or `ADMINISTRATOR`).
 *
 * @param {bigint} effectiveMask - Computed user bitmask.
 * @param {bigint} requiredFlag - Permission bit(s) required.
 * @returns {boolean}
 */
export const hasPermission = (effectiveMask, requiredFlag) => {
  const mask = parsePermissions(effectiveMask);
  if ((mask & PERMISSIONS.ADMINISTRATOR) === PERMISSIONS.ADMINISTRATOR) {
    return true;
  }
  return (mask & requiredFlag) === requiredFlag;
};

/**
 * Throws a 403 `AppError` when `effectiveMask` lacks `requiredFlag`.
 *
 * @param {bigint} effectiveMask
 * @param {bigint} requiredFlag
 * @param {string} [permissionLabel="requested action"]
 * @returns {void}
 */
export const assertPermission = (
  effectiveMask,
  requiredFlag,
  permissionLabel = "requested action"
) => {
  if (!hasPermission(effectiveMask, requiredFlag)) {
    throw new AppError(
      `Missing required guild permission: ${permissionLabel}`,
      HTTP_STATUS.FORBIDDEN
    );
  }
};

/**
 * Converts a `bigint` permission bitmask into human-readable flag names for API & diagnostics UI.
 *
 * @param {bigint} effectiveMask
 * @returns {string[]}
 */
export const describePermissions = (effectiveMask) => {
  const mask = parsePermissions(effectiveMask);
  return Object.entries(PERMISSIONS)
    .filter(([, flag]) => (mask & flag) === flag)
    .map(([name]) => name);
};
