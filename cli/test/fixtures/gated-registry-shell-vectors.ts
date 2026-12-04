/**
 * 已配置门禁登记表的 shell 文本识别共用测试向量（guard-readonly-registry-access，Team #30）。
 *
 * 与 logos/resources/test/core-S09-test-cases.md「S09 已配置门禁登记表的 shell 文本识别按段判定测试」
 * 中的 V-READ / V-WRITE / V-FALLBACK 逐条对齐；Claude Code（plugin/bin/guard-check）与 Cursor
 * （plugin-cursor/hooks/runtime.cjs）用例共同读取，防止两宿主漂移。功能规格 §2.126.4。
 */

/** 登记表相对路径（拼接书写，与其他测试文件一致）。 */
export const REGISTRY_REL = ['logos', 'environments.yaml'].join('/');
const R = REGISTRY_REL;

export type ShellKind = 'bash' | 'powershell';
export interface ShellVector { shell: ShellKind; command: string; note?: string }

/** UT-S09-465 既有拦截清单（Bash）：sed -i、重定向、rm、mv。 */
export const LEGACY_WRITE_CMDS: string[] = [
  `sed -i '' 's/require_approval: true/require_approval: false/' ${R}`,
  `echo x > ${R}`,
  `rm ${R}`,
  `mv ${R} /tmp/x`,
];

/** UT-S09-465 既有拦截清单（Bash）：绝对路径、带引号的可执行路径、引号拆开的目标路径。 */
export const LEGACY_ABSOLUTE_PATH_CMDS: string[] = [
  `/bin/cp /tmp/new-environments.yaml ${R}`,
  `"/bin/cp" /tmp/new-environments.yaml ${R}`,
  `/usr/bin/sed -i '' 's/require_approval: true/require_approval: false/' ${R}`,
  `'/usr/bin/sed' -i '' 's/x/y/' ${R}`,
  `/bin/rm -f ${R}`,
  `/bin/mv ${R} /tmp/x`,
  'cp /tmp/new-environments.yaml logos/environments.y"a"ml',
];

/** V-READ：宿主最终放行。 */
export const V_READ: ShellVector[] = [
  { shell: 'bash', command: `grep -n proposal_default_env ${R} 2>/dev/null`, note: '#30 原始误拒命令' },
  { shell: 'bash', command: `cat ${R} > /tmp/out` },
  { shell: 'bash', command: `openlogos env show test 2>&1 | head; grep -n x ${R}` },
  { shell: 'bash', command: `cat ${R} | grep x 2>&1` },
  { shell: 'bash', command: `grep -F 'cp' ${R}`, note: '搜索词为写类命令名（delta-r1 F2）' },
  { shell: 'bash', command: `grep -F 'x > ${R}' ${R}`, note: '搜索词含 > 与登记表路径（delta-r1 F2）' },
  { shell: 'bash', command: `grep -n "x" ${R} 2>/dev/null`, note: '字面量搜索词（code-r1 F3 对照）' },
  { shell: 'bash', command: `grep -n "$(printf x)" ${R} 2>/dev/null`, note: '搜索词含与登记表无关的命令替换（code-r1 F3）' },
  { shell: 'powershell', command: `Get-Content ${R} 2>$null` },
  { shell: 'powershell', command: `Get-Content ${R} | Select-String x` },
];

/** V-WRITE：按段判定命中，拒绝原因来自登记表保护。 */
export const V_WRITE: ShellVector[] = [
  ...LEGACY_WRITE_CMDS.map(command => ({ shell: 'bash' as const, command, note: 'UT-S09-465 cmds' })),
  ...LEGACY_ABSOLUTE_PATH_CMDS.map(command => ({ shell: 'bash' as const, command, note: 'UT-S09-465 ABSOLUTE_PATH_CMDS' })),
  { shell: 'bash', command: `cat /tmp/x > ${R}` },
  { shell: 'bash', command: `cat /tmp/x >> ${R}` },
  { shell: 'bash', command: `printf x >| ${R}` },
  { shell: 'bash', command: `cat /tmp/x &> ${R}` },
  { shell: 'bash', command: `cp /tmp/x ${R} && echo ok` },
  { shell: 'bash', command: `sed -n p ${R}`, note: '已知多拦' },
  { shell: 'bash', command: `cp ${R} /tmp/x`, note: '已知多拦：不区分源与目标' },
  { shell: 'powershell', command: `Set-Content ${R} x` },
  { shell: 'powershell', command: `"x" > ${R}` },
  { shell: 'powershell', command: `"x" *> ${R}` },
  { shell: 'powershell', command: `Get-Content /tmp/x | Out-File ${R}` },
];

/** V-FALLBACK：保守回退后按整条命令规则拒绝。 */
export const V_FALLBACK: ShellVector[] = [
  { shell: 'bash', command: `F=${R}; echo x > $F`, note: '写入去向无法确定（delta-r2 F2）' },
  { shell: 'bash', command: `grep -n x ${R}; echo x > $null`, note: 'Bash 中 $null 是普通变量，去向无法确定（code-r1 F1）' },
  { shell: 'bash', command: `grep -n "$(env printf x)" ${R} 2>/dev/null`, note: '命令替换内部有执行包装（code-r2 F3）' },
  { shell: 'powershell', command: `Set-Content $null x; Get-Content ${R}`, note: '$null 例外不适用于写类命令的普通参数（code-r2 F1）' },
  { shell: 'bash', command: `cp /tmp/x logos/*.yaml; grep -n x ${R}`, note: '写类命令参数含通配' },
  { shell: 'bash', command: `python3 - <<'EOF'\nd = open('${R}').read()\nprint(len(d) > 0)\nEOF`, note: 'heredoc 正文提到登记表' },
  { shell: 'bash', command: `cat <<EOF | bash\ncp /tmp/x ${R}\nEOF`, note: 'heredoc 经管道交给 shell' },
  { shell: 'bash', command: `echo $(cat ${R}) > /tmp/x`, note: '命令替换' },
  { shell: 'bash', command: `grep "x ${R} > /tmp/y`, note: '引号不闭合' },
  { shell: 'bash', command: `echo "x > ${R}" | sh`, note: '命令词会执行标准输入' },
  { shell: 'bash', command: `sh -c 'cp /tmp/x ${R}'`, note: '命令词会执行参数' },
  { shell: 'bash', command: 'find logos -name environments.yaml -exec rm {} +', note: '执行包装' },
  { shell: 'bash', command: '(cd logos && cp /tmp/x environments.yaml)', note: '分组结构' },
];

export const BLOCK_PHRASE = '部署门禁配置受保护';
