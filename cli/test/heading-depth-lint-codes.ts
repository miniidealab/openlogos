/**
 * delta-heading-depth-guidance（功能规格 §2.129.4）有意新增的 change-lint 契约：
 * - 违规码 `delta_heading_too_deep`（L4，章节 delta 正文标题按重定位规则合成后超过 H6）。
 *
 * 与 `layered-lint-codes.ts` 同一做法：零回归锚对照「改动前实测基线 + 本模块追加的部分」，
 * 承认这次有意扩充，同时保留「其它任何意外增删改序都会变红」的强度。注册表中追加在末尾
 * （紧跟 `affected_scenarios_invalid`），由 `withAcceptanceCriteriaCodes` 一并并入。
 */
export const HEADING_DEPTH_VIOLATION_CODES = ['delta_heading_too_deep'] as const;
