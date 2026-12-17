// Engram — browser half (package dsh-engram; entry id dshmem).
//
// Hand-authored client bundle in the DSH module-loader factory format:
// `window.__ModuleLoader__.load({ id, factory })`. The factory receives the
// module-table `require`, so only shell-externalized modules may be imported
// (react / react/jsx-runtime are in the static table).
//
// DSH 0.3.0 identifies a client bundle by its package name: the module id must
// equal `package.json`'s name (dsh-engram), not the internal row id (dshmem).
//
// Three surfaces are registered:
// - the Engram configuration card (Plugins → Engram → 配置) edits the settings
//   namespace through the shell's `configForms` service; secret fields are
//   write-only, never sent back as text;
// - the expandable "Engram 本回合记忆" / Engram turn memory card on `conversation.chat.turnTail`
//   reads the injected `source.view` and record block from the Turn's context
//   nodes through `useChat`;
// - the read-only "Engram" sidebar page (`sidebar.panellist` + `main`) lists
//   and filters memories through the authenticated host RPC channel.
window.__ModuleLoader__.load({
  id: 'dsh-engram',
  factory: (require) => {
    var module = { exports: {} };
    var exports = module.exports;
    Object.defineProperty(exports, Symbol.toStringTag, { value: 'Module' });

    var react = require('react');

    // Settings namespace / plugin row id (stable across the 0.3.0 rename).
    var NS = 'dshmem';
    // Bundle package name; DSH 0.3.0 keys bundle configuration slots by it.
    var PKG = 'dsh-engram';
    // Sidebar panel id / matching main-panel key, and its authenticated read channel.
    var PANEL_ID = 'engram';
    var MEMORY_CHANNEL = '/dsh-engram-memory';
    var h = react.createElement;
    var SCOPE_LABEL_KEYS = { session: 'scopeSession', project: 'scopeProject', global: 'scopeGlobal' };
    var KIND_LABEL_KEYS = { fact: 'kindFact', decision: 'kindDecision', preference: 'kindPreference', lesson: 'kindLesson', scratch: 'kindScratch' };
    var LAYER_LABEL_KEYS = { profile: 'layerProfile', recall: 'layerRecall' };
    var DIAGNOSTIC_LABEL_KEYS = {
      'vector-degraded': 'diagVectorDegraded',
      'budget-dropped': 'diagBudgetDropped',
      'budget-stubbed': 'diagBudgetStubbed',
      'first-hit-capped': 'diagFirstHitCapped',
      'profile-budget-capped': 'diagProfileBudgetCapped',
      'dedupe-dropped': 'diagDedupeDropped',
      'session-cap-dropped': 'diagSessionCapDropped',
      'profile-truncated': 'diagProfileTruncated',
      'records-truncated': 'diagRecordsTruncated',
      'session-window-expanded': 'diagSessionWindowExpanded',
    };

    var zh = {
      title: 'Engram · 记忆参数',
      intro: '这些值写回当前 profile 的插件配置；保存后在重新加载插件或重启 DSH 时生效。',
      base: '召回与预算',
      vector: '向量召回（可选）',
      autoRecall: '自动注入记忆',
      autoCaptureExplicit: '明确指令直存（“记住：”/“remember:”）',
      autoProfile: '注入稳定偏好与项目决策',
      profileTopK: '稳定记忆条数',
      profileTokens: '稳定记忆 token 预算',
      profileMinScore: '稳定记忆最低相关度（0–1）',
      autoRecallMinScore: '注入阈值（0–1）',
      injectTopK: '最多注入条数',
      injectTokens: '注入 token 预算',
      sessionWindow: '会话邻近扩展条数（0 关闭）',
      firstHitChars: '首条正文字符上限',
      firstHitRatio: '首条预算占比（0.05–1）',
      stubChars: '摘要降级长度（字符，0 关闭）',
      discloseTruncation: '披露未展示条目',
      scoreDecay: '边际效用门限（0 关闭）',
      tokenCalibration: 'token 估算校准（0.3–1.5）',
      readOnly: '只读模式',
      maxContentChars: '单条正文上限（字符）',
      maxRecordsPerScope: '单分区记忆上限',
      vectorEnabled: '启用向量召回',
      baseUrl: '兼容端点（含 /v1）',
      model: '嵌入模型',
      apiKey: 'API 密钥',
      apiKeySet: '已设置，留空保持不变',
      apiKeyUnset: '未设置',
      apiKeyClear: '清除密钥',
      apiKeyFile: '密钥文件路径',
      apiKeyEnv: '密钥环境变量名',
      maxCandidates: '每次最多嵌入条数',
      timeoutMs: '向量请求超时（毫秒）',
      minScore: '最低相似度（0–1）',
      save: '保存',
      saving: '保存中…',
      saved: '已保存，重启后生效',
      failed: '保存失败',
      unavailable: '当前 profile 不可写，或该插件未注册设置命名空间。',
      loading: '正在读取配置…',
      modified: '有未保存的修改',
      restart: '改动在重启 DSH 后生效。',
      memoryView: 'Engram 本回合记忆',
      viewRecords: '条',
      viewClean: '无降级',
      viewDiagnostics: '诊断',
      viewExpand: '展开记忆详情',
      viewCollapse: '收起记忆详情',
      viewBudget: '预算',
      viewEstimator: '估算器',
      viewIdLabel: '视图 ID',
      viewLayers: '分层',
      viewDropped: '整条丢弃',
      viewStubbed: '摘要降级',
      viewRecordsTitle: '注入的记忆',
      viewNoRecordBodies: '该视图未附带可解析的记录正文。',
      layerProfile: '稳定层',
      layerRecall: '召回',
      layerOther: '其他',
      diagVectorDegraded: '向量通道已降级，退回词法检索',
      diagBudgetDropped: '有命中因预算被整条丢弃',
      diagBudgetStubbed: '有命中仅以摘要展示',
      diagFirstHitCapped: '首条正文被预算截短',
      diagProfileBudgetCapped: '稳定层超出额度被裁剪',
      diagDedupeDropped: '已折叠近重复命中',
      diagSessionCapDropped: '超出单会话命中上限',
      diagProfileTruncated: '有稳定记忆未进入视图',
      diagRecordsTruncated: '有排序靠后的记录被截断',
      diagSessionWindowExpanded: '已补入同会话邻近记录',
      panelLabel: 'Engram',
      panelTitle: 'Engram 记忆',
      panelIntro: '浏览、检索并检查 Engram 保存的记忆；此页面只在本机读取。',
      panelRefresh: '刷新',
      panelRefreshing: '刷新中…',
      panelSearchPlaceholder: '搜索记忆内容、标签或 ID',
      panelSearch: '检索',
      panelClear: '清除',
      panelScopeAll: '全部作用域',
      panelScopeLabel: '按作用域筛选',
      panelKindAll: '全部类型',
      panelKindLabel: '按类型筛选',
      panelIncludeInactive: '含已作废/过期',
      panelOverview: '全部记忆概览（不随筛选变化）',
      statsLive: '有效记忆',
      statsScopeSession: '会话',
      statsScopeProject: '项目',
      statsScopeGlobal: '全局',
      statsInvalidated: '已作废',
      statsExpired: '已过期',
      statsPartitions: '活跃分区',
      matched: '匹配',
      panelLoading: '正在读取记忆…',
      panelLoadFailed: '读取记忆失败',
      panelUnavailable: '记忆接口不可用；请重载插件或重启 DSH 后再试。',
      panelEmpty: '没有匹配的记忆',
      panelEmptyNone: '还没有保存任何记忆',
      panelEmptyHint: '在对话中使用“记住：”或“remember:”，或让模型调用 memory_remember 写入记忆。',
      panelEmptyFilteredHint: '没有符合当前检索或筛选条件的记录；可以清除条件后重试。',
      panelLoadMore: '加载更多',
      panelLoadingMore: '加载中…',
      panelRetry: '重试',
      panelReadOnlyNote: '只读视图；新增与修改记忆请通过 memory_remember 等宿主工具完成。',
      recordUpdated: '更新于',
      recordExpires: '过期于',
      recordInvalidReason: '作废原因',
      recordImportance: '重要度',
      statusLive: '有效',
      statusInvalidated: '已作废',
      statusExpired: '已过期',
      scopeSession: '会话',
      scopeProject: '项目',
      scopeGlobal: '全局',
      kindFact: '事实',
      kindDecision: '决定',
      kindPreference: '偏好',
      kindLesson: '教训',
      kindScratch: '临时',
    };

    var en = {
      title: 'Engram · memory settings',
      intro: 'These values are written back to the profile plugin configuration; they apply when the plugin reloads or DSH restarts.',
      base: 'Recall and budget',
      vector: 'Vector recall (optional)',
      autoRecall: 'Inject memories automatically',
      autoCaptureExplicit: 'Save explicit remember commands directly',
      autoProfile: 'Inject stable preferences and project decisions',
      profileTopK: 'Stable memory count',
      profileTokens: 'Stable memory token budget',
      profileMinScore: 'Stable memory relevance floor (0–1)',
      autoRecallMinScore: 'Injection threshold (0–1)',
      injectTopK: 'Maximum injected records',
      injectTokens: 'Injection token budget',
      sessionWindow: 'Same-session neighbors to expand (0 disables)',
      firstHitChars: 'First hit body cap (characters)',
      firstHitRatio: 'First hit budget share (0.05–1)',
      stubChars: 'Stub length when a body does not fit (0 disables)',
      discloseTruncation: 'Disclose omitted records',
      scoreDecay: 'Marginal-utility gate (0 disables)',
      tokenCalibration: 'Token estimate calibration (0.3–1.5)',
      readOnly: 'Read-only mode',
      maxContentChars: 'Body limit (characters)',
      maxRecordsPerScope: 'Records per partition',
      vectorEnabled: 'Enable vector recall',
      baseUrl: 'Compatible endpoint (with /v1)',
      model: 'Embedding model',
      apiKey: 'API key',
      apiKeySet: 'Set; leave blank to keep',
      apiKeyUnset: 'Not set',
      apiKeyClear: 'Clear key',
      apiKeyFile: 'Key file path',
      apiKeyEnv: 'Key environment variable',
      maxCandidates: 'Records embedded per recall',
      timeoutMs: 'Vector request timeout (ms)',
      minScore: 'Minimum similarity (0–1)',
      save: 'Save',
      saving: 'Saving…',
      saved: 'Saved; restart to apply',
      failed: 'Save failed',
      unavailable: 'This profile is not writable, or the plugin has no settings namespace.',
      loading: 'Reading configuration…',
      modified: 'Unsaved changes',
      restart: 'Changes apply after DSH restarts.',
      memoryView: 'Engram turn memory',
      viewRecords: 'items',
      viewClean: 'clean',
      viewDiagnostics: 'diagnostics',
      viewExpand: 'Show memory details',
      viewCollapse: 'Hide memory details',
      viewBudget: 'Budget',
      viewEstimator: 'Estimator',
      viewIdLabel: 'View ID',
      viewLayers: 'Layers',
      viewDropped: 'Dropped',
      viewStubbed: 'Stubbed',
      viewRecordsTitle: 'Injected memories',
      viewNoRecordBodies: 'This view carries no parsed record lines.',
      layerProfile: 'Stable',
      layerRecall: 'Recall',
      layerOther: 'Other',
      diagVectorDegraded: 'Vector channel degraded; lexical results kept',
      diagBudgetDropped: 'A match was dropped by the budget',
      diagBudgetStubbed: 'A match is shown only as a stub',
      diagFirstHitCapped: 'The first hit body was shortened by the budget',
      diagProfileBudgetCapped: 'Stable records exceeded their allowance',
      diagDedupeDropped: 'Near-duplicate hits were folded',
      diagSessionCapDropped: 'Per-session hit cap was reached',
      diagProfileTruncated: 'Stable candidates did not enter this view',
      diagRecordsTruncated: 'Lower-ranked records were cut',
      diagSessionWindowExpanded: 'Nearby records from the same session were added',
      panelLabel: 'Engram',
      panelTitle: 'Engram memory',
      panelIntro: 'Browse, search, and inspect memories stored by Engram. This page reads your local store only.',
      panelRefresh: 'Refresh',
      panelRefreshing: 'Refreshing…',
      panelSearchPlaceholder: 'Search memory text, tags, or ID',
      panelSearch: 'Search',
      panelClear: 'Clear',
      panelScopeAll: 'All scopes',
      panelScopeLabel: 'Filter by scope',
      panelKindAll: 'All kinds',
      panelKindLabel: 'Filter by kind',
      panelIncludeInactive: 'Include revoked/expired',
      panelOverview: 'Memory overview (not filtered)',
      statsLive: 'Live memories',
      statsScopeSession: 'Session',
      statsScopeProject: 'Project',
      statsScopeGlobal: 'Global',
      statsInvalidated: 'Revoked',
      statsExpired: 'Expired',
      statsPartitions: 'Active partitions',
      matched: 'Matched',
      panelLoading: 'Loading memories…',
      panelLoadFailed: 'Could not load memories',
      panelUnavailable: 'Memory service unavailable. Reload the plugin or restart DSH and try again.',
      panelEmpty: 'No matching memories',
      panelEmptyNone: 'No memories saved yet',
      panelEmptyHint: 'Use "记住：" or "remember:" in chat, or ask the model to call memory_remember, to save one.',
      panelEmptyFilteredHint: 'No records match the current search or filters. Clear them and try again.',
      panelLoadMore: 'Load more',
      panelLoadingMore: 'Loading…',
      panelRetry: 'Retry',
      panelReadOnlyNote: 'Read-only view. Use memory tools such as memory_remember to add or change memories.',
      recordUpdated: 'Updated',
      recordExpires: 'Expires',
      recordInvalidReason: 'Revoked because',
      recordImportance: 'Importance',
      statusLive: 'Live',
      statusInvalidated: 'Revoked',
      statusExpired: 'Expired',
      scopeSession: 'Session',
      scopeProject: 'Project',
      scopeGlobal: 'Global',
      kindFact: 'Fact',
      kindDecision: 'Decision',
      kindPreference: 'Preference',
      kindLesson: 'Lesson',
      kindScratch: 'Scratch',
    };

    var FIELD_GROUPS = [
      {
        key: 'base',
        fields: [
          { path: ['autoRecall'], label: 'autoRecall', type: 'boolean' },
          { path: ['autoCaptureExplicit'], label: 'autoCaptureExplicit', type: 'boolean' },
          { path: ['autoProfile'], label: 'autoProfile', type: 'boolean' },
          { path: ['profileTopK'], label: 'profileTopK', type: 'number', min: 1, max: 10 },
          { path: ['profileTokens'], label: 'profileTokens', type: 'number', min: 0, max: 512 },
          { path: ['profileMinScore'], label: 'profileMinScore', type: 'number', step: 0.01, min: 0, max: 1 },
          { path: ['autoRecallMinScore'], label: 'autoRecallMinScore', type: 'number', step: 0.01, min: 0, max: 1 },
          { path: ['injectTopK'], label: 'injectTopK', type: 'number', min: 1, max: 20 },
          { path: ['injectTokens'], label: 'injectTokens', type: 'number', min: 0, max: 8192 },
          { path: ['sessionWindow'], label: 'sessionWindow', type: 'number', min: 0, max: 10 },
          { path: ['firstHitChars'], label: 'firstHitChars', type: 'number', min: 120, max: 4000 },
          { path: ['firstHitRatio'], label: 'firstHitRatio', type: 'number', step: 0.05, min: 0.05, max: 1 },
          { path: ['stubChars'], label: 'stubChars', type: 'number', min: 0, max: 200 },
          { path: ['discloseTruncation'], label: 'discloseTruncation', type: 'boolean' },
          { path: ['scoreDecay'], label: 'scoreDecay', type: 'number', step: 0.05, min: 0, max: 0.95 },
          { path: ['tokenCalibration'], label: 'tokenCalibration', type: 'number', step: 0.05, min: 0.3, max: 1.5 },
          { path: ['readOnly'], label: 'readOnly', type: 'boolean' },
          { path: ['maxContentChars'], label: 'maxContentChars', type: 'number', min: 16, max: 8000 },
          { path: ['maxRecordsPerScope'], label: 'maxRecordsPerScope', type: 'number', min: 1, max: 100000 },
        ],
      },
      {
        key: 'vector',
        fields: [
          { path: ['vector', 'enabled'], label: 'vectorEnabled', type: 'boolean' },
          { path: ['vector', 'baseUrl'], label: 'baseUrl', type: 'text' },
          { path: ['vector', 'model'], label: 'model', type: 'text' },
          { path: ['vector', 'apiKey'], label: 'apiKey', type: 'secret' },
          { path: ['vector', 'apiKeyFile'], label: 'apiKeyFile', type: 'text' },
          { path: ['vector', 'apiKeyEnv'], label: 'apiKeyEnv', type: 'text' },
          { path: ['vector', 'maxCandidates'], label: 'maxCandidates', type: 'number', min: 1, max: 5000 },
          { path: ['vector', 'timeoutMs'], label: 'timeoutMs', type: 'number', min: 100, max: 30000 },
          { path: ['vector', 'minScore'], label: 'minScore', type: 'number', step: 0.01, min: 0, max: 1 },
        ],
      },
    ];

    var inputStyle = {
      width: '100%',
      boxSizing: 'border-box',
      padding: '6px 8px',
      borderRadius: 6,
      border: '1px solid var(--dsw-alias-border-l2)',
      background: 'var(--dsw-alias-bg-layer-1)',
      color: 'var(--dsw-alias-label-primary)',
      font: 'inherit',
      fontSize: 13,
    };
    var labelStyle = { display: 'block', fontSize: 12, color: 'var(--dsw-alias-label-secondary)', marginBottom: 4 };
    var rowStyle = { display: 'flex', flexDirection: 'column', gap: 2 };
    var gridStyle = { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 };
    var groupStyle = { display: 'flex', flexDirection: 'column', gap: 12, marginTop: 14 };
    var headingStyle = { margin: '14px 0 0', fontSize: 14, fontWeight: 600, color: 'var(--dsw-alias-label-primary)' };
    var hintStyle = { margin: 0, fontSize: 12, color: 'var(--dsw-alias-label-secondary)' };
    var buttonStyle = {
      padding: '6px 14px',
      borderRadius: 6,
      border: '1px solid var(--dsw-alias-border-l2)',
      background: 'var(--dsw-alias-brand-primary)',
      color: 'var(--dsw-alias-bg-base)',
      font: 'inherit',
      fontSize: 13,
      cursor: 'pointer',
    };

    /** Read one nested value. */
    function readPath(value, path) {
      let current = value;
      for (const key of path) {
        if (current === null || typeof current !== 'object') return undefined;
        current = current[key];
      }
      return current;
    }

    /** Write one nested value into a draft clone. */
    function writePath(draft, path, next) {
      let current = draft;
      for (let index = 0; index < path.length - 1; index += 1) {
        const key = path[index];
        if (current[key] === null || typeof current[key] !== 'object') current[key] = {};
        current = current[key];
      }
      current[path[path.length - 1]] = next;
    }

    function samePath(path, other) {
      return path.length === other.length && path.every((key, index) => key === other[index]);
    }

    /** The settings card. */
    function SettingsCard(props) {
      const t = props.t;
      const form = props.form;
      const mirror = props.mirror;
      const snapshot = react.useSyncExternalStore(
        react.useCallback(listener => form.subscribe(listener), [form]),
        react.useCallback(() => form.getSnapshot(), [form]),
      );
      const mirrorSnapshot = react.useSyncExternalStore(
        react.useCallback(listener => mirror.subscribe(listener), [mirror]),
        react.useCallback(() => mirror.getSnapshot(), [mirror]),
      );
      const namespaceView = mirrorSnapshot.view?.namespaces?.find(view => view.ns === NS);
      const secretSet = namespaceView?.secrets?.some(secret => secret.path.join('.') === 'vector.apiKey' && secret.set === true) === true;
      const [draft, setDraft] = react.useState(null);
      const [saving, setSaving] = react.useState(false);
      const [notice, setNotice] = react.useState(null);
      const [secretCleared, setSecretCleared] = react.useState(false);

      react.useEffect(() => {
        if (snapshot.status === 'ready' && (draft === null || snapshot.revision === undefined)) {
          setDraft(JSON.parse(JSON.stringify(snapshot.value ?? {})));
        }
      }, [snapshot.status, snapshot.revision, snapshot.value, draft]);

      if (snapshot.status === 'loading') return h('p', { style: hintStyle }, t('loading'));
      if (snapshot.status !== 'ready') return h('p', { style: hintStyle }, t('unavailable'));

      const value = draft ?? snapshot.value ?? {};
      const changed = [];
      for (const group of FIELD_GROUPS) {
        for (const field of group.fields) {
          if (field.type === 'secret') continue;
          const current = readPath(snapshot.value ?? {}, field.path);
          const next = readPath(value, field.path);
          if (JSON.stringify(current) !== JSON.stringify(next)) changed.push({ field, value: next });
        }
      }
      const secretDraft = readPath(value, ['vector', 'apiKey']);
      const dirty = changed.length > 0 || secretCleared || (typeof secretDraft === 'string' && secretDraft !== '');

      const update = (field, next) => {
        setDraft(current => {
          const copy = JSON.parse(JSON.stringify(current ?? snapshot.value ?? {}));
          writePath(copy, field.path, next);
          return copy;
        });
        setNotice(null);
      };

      const save = async () => {
        setSaving(true);
        setNotice(null);
        try {
          const ops = changed.map(entry => ({ op: 'set', path: entry.field.path, value: entry.value }));
          if (typeof secretDraft === 'string' && secretDraft !== '') {
            ops.push({ op: 'set', path: ['vector', 'apiKey'], value: secretDraft });
          }
          if (secretCleared) ops.push({ op: 'unset', path: ['vector', 'apiKey'] });
          const ok = ops.length === 0 ? true : await form.mutate(ops, snapshot.revision);
          if (!ok) {
            setNotice({ kind: 'error', text: t('failed') });
            return;
          }
          setSecretCleared(false);
          if (draft !== null) setDraft({ ...draft, vector: { ...(draft.vector ?? {}), apiKey: '' } });
          setNotice({ kind: 'ok', text: t('saved') });
        } catch (error) {
          setNotice({ kind: 'error', text: `${t('failed')}: ${error instanceof Error ? error.message : String(error)}` });
        } finally {
          setSaving(false);
        }
      };

      const renderField = field => {
        const id = `dshmem-${field.path.join('-')}`;
        const current = readPath(value, field.path);
        const label = t(field.label);
        if (field.type === 'boolean') {
          return h('label', { key: id, style: { ...rowStyle, flexDirection: 'row', alignItems: 'center', gap: 8 } },
            h('input', {
              id,
              type: 'checkbox',
              checked: current === true,
              onChange: event => update(field, event.target.checked),
            }),
            h('span', { style: { fontSize: 13, color: 'var(--dsw-alias-label-primary)' } }, label));
        }
        if (field.type === 'secret') {
          const set = secretSet;
          return h('div', { key: id, style: rowStyle },
            h('label', { htmlFor: id, style: labelStyle }, `${label}${set ? ` · ${t('apiKeySet')}` : ` · ${t('apiKeyUnset')}`}`),
            h('input', {
              id,
              type: 'password',
              autoComplete: 'new-password',
              value: typeof current === 'string' ? current : '',
              placeholder: set ? '********' : '',
              style: inputStyle,
              onChange: event => {
                setSecretCleared(false);
                update(field, event.target.value);
              },
            }),
            set
              ? h('button', {
                type: 'button',
                onClick: () => {
                  setSecretCleared(true);
                  update(field, '');
                },
                style: { alignSelf: 'flex-start', background: 'none', border: 'none', padding: 0, marginTop: 4, fontSize: 12, color: 'var(--dsw-alias-label-secondary)', cursor: 'pointer', textDecoration: 'underline' },
              }, t('apiKeyClear'))
              : null);
        }
        return h('div', { key: id, style: rowStyle },
          h('label', { htmlFor: id, style: labelStyle }, label),
          h('input', {
            id,
            type: field.type === 'number' ? 'number' : 'text',
            value: current === undefined || current === null ? '' : String(current),
            step: field.step,
            min: field.min,
            max: field.max,
            style: inputStyle,
            onChange: event => update(field, field.type === 'number'
              ? (event.target.value === '' ? 0 : Number(event.target.value))
              : event.target.value),
          }));
      };

      return h('div', { style: { display: 'flex', flexDirection: 'column', gap: 10, maxWidth: 760 } },
        h('h3', { style: { margin: 0, fontSize: 16, fontWeight: 600, color: 'var(--dsw-alias-label-primary)' } }, t('title')),
        h('p', { style: hintStyle }, t('intro')),
        FIELD_GROUPS.map(group => h('section', { key: group.key, style: groupStyle },
          h('h4', { style: { ...headingStyle, marginTop: 0 } }, t(group.key)),
          h('div', { style: gridStyle }, group.fields.map(renderField)))),
        h('div', { style: { display: 'flex', alignItems: 'center', gap: 12, marginTop: 8 } },
          h('button', {
            type: 'button',
            style: { ...buttonStyle, opacity: !dirty || saving || snapshot.writable === false ? 0.5 : 1 },
            disabled: !dirty || saving || snapshot.writable === false,
            onClick: () => { void save(); },
          }, saving ? t('saving') : t('save')),
          dirty ? h('span', { style: hintStyle }, t('modified')) : null,
          notice !== null
            ? h('span', { style: { ...hintStyle, color: notice.kind === 'error' ? 'var(--dsw-alias-state-error-primary)' : 'var(--dsw-alias-label-secondary)' } }, notice.text)
            : null),
        h('p', { style: hintStyle }, t('restart')));
    }

    /** Extract plain text from a message content array or string. */
    function textOfContent(value) {
      if (typeof value === 'string') return value;
      if (!Array.isArray(value)) return '';
      const parts = [];
      for (const block of value) {
        if (block !== null && typeof block === 'object' && block.type === 'text' && typeof block.text === 'string') {
          parts.push(block.text);
        }
      }
      return parts.join('\n');
    }

    /** Find the injected memory view and text in one event/message list. */
    function entryFromList(value) {
      if (!Array.isArray(value)) return null;
      let found = null;
      for (const item of value) {
        if (item === null || typeof item !== 'object') continue;
        const data = item.type === 'user/message' && item.data !== null && typeof item.data === 'object' ? item.data : item;
        const source = data.source;
        if (source !== null && typeof source === 'object' && source.kind === 'dshmem' && source.view !== undefined) {
          found = { view: source.view, text: textOfContent(data.content) };
        }
      }
      return found;
    }

    /**
     * Find the memory entry a direct turn-tail prop shape carried. The
     * turn-tail owner is not part of this plugin's API, so several documented
     * shapes are accepted and a missing one simply renders nothing.
     */
    function readMemoryEntry(props) {
      const direct = props?.view ?? props?.memoryView ?? props?.session?.view;
      if (direct !== null && direct !== undefined && typeof direct === 'object') {
        return { view: direct, text: typeof props?.text === 'string' ? props.text : '' };
      }
      const lists = [
        props?.events,
        props?.messages,
        props?.session?.events,
        props?.session?.session?.events,
        props?.session?.messages,
        props?.turn?.events,
      ];
      for (const list of lists) {
        const entry = entryFromList(list);
        if (entry !== null) return entry;
      }
      return null;
    }

    /** Reduce a view envelope to the numbers and codes the card shows. */
    function summarizeMemoryView(view) {
      const layers = Array.isArray(view.layers) ? view.layers : [];
      const diagnostics = Array.isArray(view.diagnostics) ? view.diagnostics : [];
      return {
        records: layers.reduce((sum, layer) => sum + (Number(layer?.records) || 0), 0),
        used: Number(view.used) || 0,
        limit: Number(view.limit) || 0,
        dropped: Number(view.dropped) || 0,
        stubbed: Number(view.stubbed) || 0,
        diagnostics,
      };
    }

    /** Pick the source-bearing data out of one Chat context node. */
    function dataOfChatNode(node) {
      if (node === null || typeof node !== 'object') return null;
      const data = node.data !== null && typeof node.data === 'object' ? node.data : node;
      const source = data.source;
      if (source === null || typeof source !== 'object') return null;
      if (source.kind !== 'dshmem' || source.view === undefined) return null;
      return data;
    }

    /**
     * Select the memory data for one Turn from the 0.3.0 Chat snapshot. The
     * selector returns the stable data object from the snapshot (never a new
     * wrapper), so useChat does not see a fresh reference on every render.
     */
    function selectChatMemoryData(snapshot, turnNumber, seq) {
      if (snapshot === null || snapshot === undefined || typeof snapshot !== 'object') return null;
      if (typeof turnNumber === 'number' && snapshot.locations !== undefined
        && typeof snapshot.locations.getTurn === 'function' && snapshot.nodes !== undefined
        && typeof snapshot.nodes.get === 'function') {
        const keys = snapshot.locations.getTurn(turnNumber);
        if (Array.isArray(keys)) {
          let fromTurn = null;
          for (const key of keys) {
            const data = dataOfChatNode(snapshot.nodes.get(key));
            if (data !== null) fromTurn = data;
          }
          if (fromTurn !== null) return fromTurn;
        }
      }
      const legacy = snapshot.legacy !== null && typeof snapshot.legacy === 'object' ? snapshot.legacy.nodes : undefined;
      if (Array.isArray(legacy)) {
        let fromLegacy = null;
        for (const node of legacy) {
          if (node === null || typeof node !== 'object') continue;
          if (typeof seq === 'number' && typeof node.seq === 'number' && node.seq > seq) continue;
          const data = dataOfChatNode(node);
          if (data !== null) fromLegacy = data;
        }
        if (fromLegacy !== null) return fromLegacy;
      }
      return null;
    }

    /** Read one diagnostic code from either a string or { code } object. */
    function diagnosticCodeOf(item) {
      if (typeof item === 'string') return item;
      if (item !== null && typeof item === 'object' && typeof item.code === 'string') return item.code;
      return '';
    }

    /** Parse the record lines of an injected memory block into display rows. */
    function parseInjectedRecords(text) {
      if (typeof text !== 'string' || text === '') return [];
      const records = [];
      for (const raw of text.split(/\r?\n/u)) {
        const line = raw.trim();
        if (line === '' || line[0] !== '[') continue;
        const close = line.indexOf('] ');
        if (close <= 1) continue;
        const meta = line.slice(1, close).split(' · ');
        if (meta.length < 3) continue;
        const ref = meta[2];
        const at = ref.lastIndexOf('@');
        if (at <= 0) continue;
        const rev = ref.slice(at + 1);
        if (!/^\d+$/u.test(rev)) continue;
        records.push({
          scope: meta[0],
          kind: meta[1],
          id: ref.slice(0, at),
          rev,
          date: meta.length > 3 ? meta.slice(3).join(' · ') : '',
          body: line.slice(close + 2),
        });
      }
      return records;
    }

    function scopeLabel(scope, translate) {
      const key = SCOPE_LABEL_KEYS[scope];
      return key === undefined ? String(scope) : translate(key);
    }

    function kindLabel(kind, translate) {
      const key = KIND_LABEL_KEYS[kind];
      return key === undefined ? String(kind) : translate(key);
    }

    function layerLabel(name, translate) {
      const key = LAYER_LABEL_KEYS[name];
      return key === undefined ? String(name) : translate(key);
    }

    function diagnosticLabel(code, translate) {
      const key = DIAGNOSTIC_LABEL_KEYS[code];
      return key === undefined ? code : translate(key);
    }

    /** Engram's layered memory glyph, drawn with theme colors. */
    function MemoryGlyph(props) {
      const size = props !== null && typeof props === 'object' && typeof props.size === 'number' ? props.size : 16;
      return h('svg', {
        width: size,
        height: size,
        viewBox: '0 0 24 24',
        fill: 'none',
        stroke: 'currentColor',
        strokeWidth: 1.7,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
        'aria-hidden': 'true',
        focusable: 'false',
        style: { display: 'block' },
      },
        h('path', { d: 'M12 3.5 3.5 8 12 12.5 20.5 8 12 3.5Z' }),
        h('path', { d: 'm4 12 8 4.5 8-4.5' }),
        h('path', { d: 'm4 16 8 4.5 8-4.5' }));
    }

    var VIEW_CARD_CSS = `
.engram-view-card { margin: 4px 0 2px; font-family: inherit; }
.engram-view-head { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; width: 100%; box-sizing: border-box; padding: 5px 8px; border-radius: 8px; border: 1px solid transparent; background: transparent; color: var(--dsw-alias-label-secondary); font: inherit; font-size: 12px; line-height: 1.4; cursor: pointer; text-align: left; }
.engram-view-head:hover { background: var(--dsw-alias-bg-layer-2); border-color: var(--dsw-alias-border-l1); }
.engram-view-head:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 1px; }
.engram-view-head > svg { color: var(--dsw-alias-brand-primary); flex: none; }
.engram-view-title { color: var(--dsw-alias-label-primary); font-weight: 600; }
.engram-view-stat { color: var(--dsw-alias-label-secondary); white-space: nowrap; }
.engram-view-meter { display: inline-block; width: 54px; height: 4px; border-radius: 999px; background: var(--dsw-alias-bg-layer-2); overflow: hidden; flex: none; }
.engram-view-meter > span { display: block; height: 100%; background: var(--dsw-alias-brand-primary); border-radius: inherit; }
.engram-view-warn { color: var(--dsw-alias-state-warn-primary); white-space: normal; overflow-wrap: anywhere; }
.engram-view-chevron { display: inline-flex; margin-left: auto; color: var(--dsw-alias-label-secondary); transition: transform .15s ease; flex: none; }
.engram-view-chevron.open { transform: rotate(180deg); }
.engram-view-body { margin: 6px 8px 2px 34px; padding: 10px 12px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 8px; background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-secondary); font-size: 12px; line-height: 1.55; display: flex; flex-direction: column; gap: 8px; }
.engram-view-meta { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 14px; color: var(--dsw-alias-label-secondary); }
.engram-view-meta code, .engram-view-record-id, .engram-view-diags code { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 11px; color: var(--dsw-alias-label-primary); }
.engram-view-chip { display: inline-flex; align-items: center; padding: 1px 6px; border-radius: 999px; border: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-secondary); font-size: 11px; line-height: 1.4; white-space: nowrap; }
.engram-view-layers { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
.engram-view-label { color: var(--dsw-alias-label-secondary); }
.engram-view-diags { margin: 0; padding: 0; list-style: none; display: flex; flex-direction: column; gap: 3px; }
.engram-view-diags li { color: var(--dsw-alias-state-warn-primary); display: flex; flex-wrap: wrap; gap: 6px; align-items: baseline; }
.engram-view-records { display: flex; flex-direction: column; gap: 6px; }
.engram-view-records-title { color: var(--dsw-alias-label-primary); font-weight: 600; }
.engram-view-record { padding: 7px 9px; border-radius: 6px; background: var(--dsw-alias-bg-layer-2); display: flex; flex-direction: column; gap: 3px; }
.engram-view-record-meta { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
.engram-view-record-body { color: var(--dsw-alias-label-primary); white-space: pre-wrap; overflow-wrap: anywhere; }
.engram-view-empty { margin: 0; color: var(--dsw-alias-label-secondary); }
@media (max-width: 560px) { .engram-view-body { margin-left: 8px; } }
@media (prefers-reduced-motion: reduce) { .engram-view-chevron { transition: none; } }
`;

    /** The expandable turn-tail memory card modeled after Mnemon's turn bar. */
    function MemoryCard(props) {
      const view = props.view;
      const translate = props.t;
      const summary = summarizeMemoryView(view);
      const layers = Array.isArray(view.layers) ? view.layers : [];
      const diagnostics = summary.diagnostics.map(diagnosticCodeOf).filter(code => code !== '');
      const records = parseInjectedRecords(props.text);
      const [open, setOpen] = react.useState(false);
      const expanded = open === true;
      const percent = summary.limit > 0 ? Math.max(0, Math.min(100, Math.round((summary.used / summary.limit) * 100))) : 0;
      const headerChildren = [
        h(MemoryGlyph, { key: 'icon', size: 15 }),
        h('span', { key: 'title', className: 'engram-view-title' }, translate('memoryView')),
        h('span', { key: 'count', className: 'engram-view-stat' }, `${summary.records} ${translate('viewRecords')}`),
        h('span', { key: 'used', className: 'engram-view-stat' }, `${summary.used}/${summary.limit} tokens`),
        h('span', { key: 'meter', className: 'engram-view-meter', 'aria-hidden': 'true' }, h('span', { style: { width: `${percent}%` } })),
      ];
      if (diagnostics.length > 0) {
        headerChildren.push(h('span', { key: 'diag', className: 'engram-view-warn' }, `${translate('viewDiagnostics')}: ${diagnostics.join(', ')}`));
      }
      headerChildren.push(h('span', {
        key: 'chevron',
        className: expanded ? 'engram-view-chevron open' : 'engram-view-chevron',
        'aria-hidden': 'true',
      }, h('svg', {
        width: 14, height: 14, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
        strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round',
      }, h('path', { d: 'm6 9 6 6 6-6' }))));
      const header = h('button', {
        type: 'button',
        className: 'engram-view-head',
        'aria-expanded': expanded,
        title: expanded ? translate('viewCollapse') : translate('viewExpand'),
        onClick: () => setOpen(value => !value),
      }, ...headerChildren);
      let body = null;
      if (expanded) {
        const meta = [
          h('span', { key: 'id' }, `${translate('viewIdLabel')} `, h('code', null, typeof view.id === 'string' ? view.id : '')),
          h('span', { key: 'budget' }, `${translate('viewBudget')} ${summary.used}/${summary.limit}`),
        ];
        if (typeof view.estimator === 'string' && view.estimator !== '') {
          meta.push(h('span', { key: 'estimator' }, `${translate('viewEstimator')} ${view.estimator}`));
        }
        if (summary.dropped > 0) meta.push(h('span', { key: 'dropped' }, `${translate('viewDropped')} ${summary.dropped}`));
        if (summary.stubbed > 0) meta.push(h('span', { key: 'stubbed' }, `${translate('viewStubbed')} ${summary.stubbed}`));
        body = h('div', { className: 'engram-view-body' },
          h('div', { className: 'engram-view-meta' }, ...meta),
          layers.length > 0
            ? h('div', { className: 'engram-view-layers' },
                h('span', { className: 'engram-view-label' }, `${translate('viewLayers')}:`),
                ...layers.map((layer, index) => h('span', { key: `layer-${index}`, className: 'engram-view-chip' },
                  `${layerLabel(layer?.name, translate)} ${Number(layer?.records) || 0}`)))
            : null,
          diagnostics.length > 0
            ? h('ul', { className: 'engram-view-diags' }, ...diagnostics.map(code => h('li', { key: code },
                h('code', null, code),
                h('span', null, diagnosticLabel(code, translate)))))
            : null,
          records.length > 0
            ? h('div', { className: 'engram-view-records' },
                h('div', { className: 'engram-view-records-title' }, `${translate('viewRecordsTitle')} · ${records.length}`),
                ...records.map((record, index) => h('div', { key: `${record.id}-${index}`, className: 'engram-view-record' },
                  h('div', { className: 'engram-view-record-meta' },
                    h('span', { className: 'engram-view-chip' }, `${scopeLabel(record.scope, translate)} · ${kindLabel(record.kind, translate)}`),
                    h('span', { className: 'engram-view-record-id' }, `${record.id}@${record.rev}`),
                    record.date !== '' ? h('span', { className: 'engram-view-label' }, record.date) : null),
                  h('div', { className: 'engram-view-record-body' }, record.body))))
            : h('p', { className: 'engram-view-empty' }, translate('viewNoRecordBodies'))
        );
      }
      return h('div', { className: 'engram-view-card' }, h('style', null, VIEW_CARD_CSS), header, body);
    }

    let fallbackTranslate = key => key;

    /**
     * 0.3.0 turn-tail reader. The owner supplies the Turn location and the
     * Chat selector hook as standard props; the memory view and its injected
     * text come from the Turn's context nodes.
     */
    function ChatMemoryViewTail(props) {
      const translate = typeof props.t === 'function' ? props.t : fallbackTranslate;
      const turnNumber = typeof props.turn === 'number'
        ? props.turn
        : props.turn !== null && typeof props.turn === 'object' && typeof props.turn.turn === 'number'
          ? props.turn.turn
          : undefined;
      const seq = typeof props.seq === 'number' ? props.seq : undefined;
      const data = props.useChat(snapshot => selectChatMemoryData(snapshot, turnNumber, seq));
      if (data === null || data === undefined || typeof data !== 'object') return null;
      const source = data.source;
      const view = source !== null && typeof source === 'object' ? source.view : undefined;
      if (view === null || view === undefined || typeof view !== 'object') return null;
      return h(MemoryCard, { view, text: textOfContent(data.content), t: translate });
    }

    /** Resolve the owner-provided ConfigPageForm into the shape SettingsCard reads. */
    function ownerFormSource(ownerForm) {
      if (ownerForm === null || typeof ownerForm !== 'object') return null;
      if (typeof ownerForm.mutate !== 'function' || ownerForm.state === null || typeof ownerForm.state !== 'object') return null;
      return {
        getSnapshot: () => ownerForm.state,
        subscribe: () => () => {},
        mutate: (ops, revision) => ownerForm.mutate(ops, revision),
      };
    }

    /** Sidebar icon for the Engram memory panel. */
    function MemoryPanelIcon(props) {
      const size = props !== null && typeof props === 'object' && typeof props.size === 'number' ? props.size : 20;
      return h(MemoryGlyph, { size });
    }

    function formatTimestamp(value) {
      if (typeof value !== 'string' || value === '') return '';
      const date = new Date(value);
      if (Number.isNaN(date.getTime())) return value;
      try {
        return date.toLocaleString();
      } catch {
        return value;
      }
    }

    function memoryPageError(error, translate) {
      if (error !== null && typeof error === 'object' && error.code === 'unavailable') return translate('panelUnavailable');
      if (error !== null && typeof error === 'object' && typeof error.message === 'string' && error.message !== '') return error.message;
      return translate('panelLoadFailed');
    }

    /** Call the read-only host inventory endpoint over the authenticated channel. */
    async function fetchMemoryPage(connection, input, signal) {
      if (connection === null || connection === undefined
        || connection.rpc === null || typeof connection.rpc !== 'object'
        || typeof connection.rpc.call !== 'function') {
        const error = new Error('memory service unavailable');
        error.code = 'unavailable';
        throw error;
      }
      const result = await connection.rpc.call(MEMORY_CHANNEL, 'list', input, signal);
      if (result === null || typeof result !== 'object') throw new Error('invalid memory response');
      if (result.ok !== true) {
        const error = new Error(result.error !== null && typeof result.error === 'object' && typeof result.error.message === 'string'
          ? result.error.message
          : 'memory request failed');
        error.code = result.error !== null && typeof result.error === 'object' && typeof result.error.code === 'string'
          ? result.error.code
          : 'error';
        throw error;
      }
      const value = result.value;
      if (value === null || typeof value !== 'object' || !Array.isArray(value.items)) {
        throw new Error('invalid memory response');
      }
      return value;
    }

    var PANEL_CSS = `
.engram-page { box-sizing: border-box; height: 100%; overflow-y: auto; padding: 24px 28px 40px; color: var(--dsw-alias-label-primary); background: var(--dsw-alias-bg-base); }
.engram-page * { box-sizing: border-box; }
.engram-page-inner { max-width: 960px; margin: 0 auto; display: flex; flex-direction: column; gap: 16px; }
.engram-page-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; flex-wrap: wrap; }
.engram-page-title-row { display: flex; align-items: center; gap: 10px; }
.engram-page-logo { width: 34px; height: 34px; border-radius: 9px; border: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-brand-primary); display: inline-flex; align-items: center; justify-content: center; flex: none; }
.engram-page-title { margin: 0; font-size: 20px; line-height: 1.3; font-weight: 600; }
.engram-page-intro { margin: 4px 0 0; color: var(--dsw-alias-label-secondary); font-size: 13px; line-height: 1.5; max-width: 640px; }
.engram-page-btn { display: inline-flex; align-items: center; justify-content: center; gap: 6px; padding: 6px 12px; border-radius: 7px; border: 1px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); font: inherit; font-size: 13px; line-height: 1.4; cursor: pointer; }
.engram-page-btn:hover:not(:disabled) { background: var(--dsw-alias-bg-layer-2); }
.engram-page-btn:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 1px; }
.engram-page-btn:disabled { opacity: .55; cursor: default; }
.engram-page-stats { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 10px; }
.engram-page-stat { border: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-layer-1); border-radius: 10px; padding: 12px 14px; display: flex; flex-direction: column; gap: 4px; }
.engram-page-stat-label { color: var(--dsw-alias-label-secondary); font-size: 12px; }
.engram-page-stat-value { color: var(--dsw-alias-label-primary); font-size: 22px; line-height: 1.2; font-weight: 600; font-variant-numeric: tabular-nums; }
.engram-page-substats { display: flex; flex-wrap: wrap; gap: 6px 12px; color: var(--dsw-alias-label-secondary); font-size: 12px; }
.engram-page-toolbar { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; padding: 12px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 10px; background: var(--dsw-alias-bg-layer-1); }
.engram-page-search { flex: 1 1 220px; min-width: 180px; }
.engram-page-input, .engram-page-select { height: 34px; padding: 6px 10px; border-radius: 7px; border: 1px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary); font: inherit; font-size: 13px; }
.engram-page-input { width: 100%; }
.engram-page-input:focus-visible, .engram-page-select:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 1px; }
.engram-page-check { display: inline-flex; align-items: center; gap: 6px; color: var(--dsw-alias-label-secondary); font-size: 12px; white-space: nowrap; cursor: pointer; }
.engram-page-resultbar { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; color: var(--dsw-alias-label-secondary); font-size: 12px; }
.engram-page-section-label { color: var(--dsw-alias-label-secondary); font-size: 12px; line-height: 1.4; }
.engram-page-more { display: flex; flex-direction: column; align-items: center; gap: 6px; }
.engram-page-banner { border: 1px solid var(--dsw-alias-state-error-primary); border-radius: 8px; padding: 8px 10px; display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; color: var(--dsw-alias-label-secondary); font-size: 12px; background: var(--dsw-alias-bg-layer-1); }
.engram-page-list { display: flex; flex-direction: column; gap: 8px; }
.engram-page-card { border: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-layer-1); border-radius: 10px; padding: 12px 14px; display: flex; flex-direction: column; gap: 8px; }
.engram-page-card-head { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 8px; }
.engram-page-chip { display: inline-flex; align-items: center; padding: 2px 7px; border-radius: 999px; border: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-secondary); font-size: 11px; line-height: 1.4; white-space: nowrap; }
.engram-page-chip-scope { color: var(--dsw-alias-brand-primary); border-color: var(--dsw-alias-border-l2); }
.engram-page-chip-warn { color: var(--dsw-alias-state-warn-primary); }
.engram-page-chip-error { color: var(--dsw-alias-state-error-primary); }
.engram-page-card-id { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; color: var(--dsw-alias-label-secondary); font-size: 11px; margin-left: auto; }
.engram-page-card-content { margin: 0; color: var(--dsw-alias-label-primary); font-size: 13px; line-height: 1.6; white-space: pre-wrap; overflow-wrap: anywhere; }
.engram-page-card-foot { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 12px; color: var(--dsw-alias-label-secondary); font-size: 12px; line-height: 1.4; }
.engram-page-tag { color: var(--dsw-alias-brand-primary); }
.engram-page-importance { color: var(--dsw-alias-label-secondary); font-size: 12px; }
.engram-page-state { border: 1px dashed var(--dsw-alias-border-l2); border-radius: 10px; padding: 26px 18px; display: flex; flex-direction: column; align-items: center; gap: 8px; text-align: center; color: var(--dsw-alias-label-secondary); font-size: 13px; background: var(--dsw-alias-bg-layer-1); }
.engram-page-state strong { color: var(--dsw-alias-label-primary); font-weight: 600; font-size: 14px; }
.engram-page-state-error { border-style: solid; border-color: var(--dsw-alias-state-error-primary); }
.engram-page-note { color: var(--dsw-alias-label-secondary); font-size: 12px; line-height: 1.5; margin: 0; }
@media (max-width: 620px) { .engram-page { padding: 16px 14px 28px; } .engram-page-card-id { margin-left: 0; } }
`;

    /**
     * Engram's memory page: a read-only overview, filterable list, and manual
     * refresh modeled on Mnemon's memory-system panel. All data comes from the
     * host via the authenticated connection RPC channel.
     */
    function MemoryPanel(props) {
      const translate = typeof props.t === 'function' ? props.t : fallbackTranslate;
      const connection = props.connection;
      const initial = props.initialSnapshot !== undefined && props.initialSnapshot !== null ? props.initialSnapshot : null;
      const [data, setData] = react.useState(initial);
      const [loading, setLoading] = react.useState(initial === null);
      const [refreshing, setRefreshing] = react.useState(false);
      const [error, setError] = react.useState(null);
      const [queryDraft, setQueryDraft] = react.useState('');
      const [appliedQuery, setAppliedQuery] = react.useState('');
      const [scopeFilter, setScopeFilter] = react.useState('');
      const [kindFilter, setKindFilter] = react.useState('');
      const [includeInactive, setIncludeInactive] = react.useState(false);
      const [refreshTick, setRefreshTick] = react.useState(0);
      const [loadingMore, setLoadingMore] = react.useState(false);
      const [moreError, setMoreError] = react.useState(null);
      const generation = react.useRef(0);

      const buildInput = offset => ({
        ...appliedQuery === '' ? {} : { query: appliedQuery },
        ...scopeFilter === '' ? {} : { scope: scopeFilter },
        ...kindFilter === '' ? {} : { kind: kindFilter },
        includeInvalidated: includeInactive,
        limit: 40,
        offset,
      });

      react.useEffect(() => {
        const current = generation.current + 1;
        generation.current = current;
        let cancelled = false;
        const controller = typeof AbortController === 'function' ? new AbortController() : null;
        if (data === null) setLoading(true);
        else setRefreshing(true);
        setError(null);
        setLoadingMore(false);
        setMoreError(null);
        fetchMemoryPage(connection, buildInput(0), controller !== null ? controller.signal : undefined).then(value => {
          if (cancelled || generation.current !== current) return;
          setData(value);
          setLoading(false);
          setRefreshing(false);
        }).catch(fetchError => {
          if (cancelled || generation.current !== current
            || (fetchError !== null && typeof fetchError === 'object' && fetchError.name === 'AbortError')) return;
          setError(fetchError);
          setLoading(false);
          setRefreshing(false);
        });
        return () => {
          cancelled = true;
          if (generation.current === current) generation.current = current + 1;
          if (controller !== null) controller.abort();
        };
      }, [connection, appliedQuery, scopeFilter, kindFilter, includeInactive, refreshTick]);

      // Typing applies the query after a short pause; the Search button and any
      // filter change flush it immediately, so both controls stay in sync.
      react.useEffect(() => {
        const next = queryDraft.trim();
        if (next === appliedQuery) return undefined;
        const timer = setTimeout(() => setAppliedQuery(next), 250);
        return () => clearTimeout(timer);
      }, [queryDraft, appliedQuery]);

      const retry = () => setRefreshTick(value => value + 1);

      const flushQuery = () => {
        const next = queryDraft.trim();
        if (next !== appliedQuery) setAppliedQuery(next);
      };

      const applySearch = event => {
        if (event !== null && typeof event === 'object' && typeof event.preventDefault === 'function') event.preventDefault();
        const next = queryDraft.trim();
        if (next === appliedQuery) setRefreshTick(value => value + 1);
        else setAppliedQuery(next);
      };

      const clearFilters = () => {
        const alreadyClear = queryDraft === '' && appliedQuery === '' && scopeFilter === '' && kindFilter === '' && !includeInactive;
        setQueryDraft('');
        setAppliedQuery('');
        setScopeFilter('');
        setKindFilter('');
        setIncludeInactive(false);
        if (alreadyClear) setRefreshTick(value => value + 1);
      };

      const loadMore = () => {
        if (loadingMore || loading === true || refreshing === true || data === null || data.hasMore !== true) return;
        const current = generation.current;
        setLoadingMore(true);
        setMoreError(null);
        fetchMemoryPage(connection, buildInput(data.items.length), undefined).then(next => {
          if (generation.current !== current) return;
          setData(current => {
            if (current === null) return next;
            return { ...next, items: [...current.items, ...next.items] };
          });
          setLoadingMore(false);
        }).catch(fetchError => {
          if (generation.current !== current) return;
          setMoreError(fetchError);
          setLoadingMore(false);
        });
      };

      const hasData = data !== null && typeof data === 'object';
      const totals = hasData && data.totals !== null && typeof data.totals === 'object' ? data.totals : null;
      const byScope = hasData && data.byScope !== null && typeof data.byScope === 'object' ? data.byScope : {};
      const items = hasData && Array.isArray(data.items) ? data.items : [];
      const busy = loading === true || refreshing === true;
      const filtersActive = queryDraft.trim() !== '' || appliedQuery !== '' || scopeFilter !== '' || kindFilter !== '' || includeInactive;
      const refreshLabel = loading === true && !hasData
        ? translate('panelLoading')
        : busy ? translate('panelRefreshing') : translate('panelRefresh');

      const statCard = (label, value) => h('div', { className: 'engram-page-stat' },
        h('span', { className: 'engram-page-stat-label' }, label),
        h('span', { className: 'engram-page-stat-value' }, String(Number(value) || 0)));

      const stats = totals === null
        ? null
        : h('div', { className: 'engram-page-stats' },
            statCard(translate('statsLive'), totals.live),
            statCard(translate('statsScopeSession'), byScope.session),
            statCard(translate('statsScopeProject'), byScope.project),
            statCard(translate('statsScopeGlobal'), byScope.global));

      const subStats = totals === null
        ? null
        : h('div', { className: 'engram-page-substats' },
            h('span', null, `${translate('statsInvalidated')} ${Number(totals.invalidated) || 0}`),
            h('span', null, '·'),
            h('span', null, `${translate('statsExpired')} ${Number(totals.expired) || 0}`),
            h('span', null, '·'),
            h('span', null, `${translate('statsPartitions')} ${Number(totals.partitions) || 0}`));
      const overviewLabel = totals === null
        ? null
        : h('div', { className: 'engram-page-section-label' }, translate('panelOverview'));

      const option = (value, label) => h('option', { key: value === '' ? 'all' : value, value }, label);

      const toolbar = h('form', { className: 'engram-page-toolbar', onSubmit: applySearch },
        h('input', {
          className: 'engram-page-input engram-page-search',
          type: 'search',
          value: queryDraft,
          placeholder: translate('panelSearchPlaceholder'),
          'aria-label': translate('panelSearchPlaceholder'),
          onChange: event => setQueryDraft(event.target.value),
        }),
        h('button', { type: 'submit', className: 'engram-page-btn' }, translate('panelSearch')),
        h('button', { type: 'button', className: 'engram-page-btn', onClick: clearFilters }, translate('panelClear')),
        h('select', {
          className: 'engram-page-select',
          'aria-label': translate('panelScopeLabel'),
          value: scopeFilter,
          onChange: event => { setScopeFilter(event.target.value); flushQuery(); },
        },
          option('', translate('panelScopeAll')),
          option('session', scopeLabel('session', translate)),
          option('project', scopeLabel('project', translate)),
          option('global', scopeLabel('global', translate))),
        h('select', {
          className: 'engram-page-select',
          'aria-label': translate('panelKindLabel'),
          value: kindFilter,
          onChange: event => { setKindFilter(event.target.value); flushQuery(); },
        },
          option('', translate('panelKindAll')),
          option('fact', kindLabel('fact', translate)),
          option('decision', kindLabel('decision', translate)),
          option('preference', kindLabel('preference', translate)),
          option('lesson', kindLabel('lesson', translate)),
          option('scratch', kindLabel('scratch', translate))),
        h('label', { className: 'engram-page-check' },
          h('input', {
            type: 'checkbox',
            checked: includeInactive,
            onChange: event => { setIncludeInactive(event.target.checked); flushQuery(); },
          }),
          h('span', null, translate('panelIncludeInactive'))));

      const renderRecord = (record, index) => {
        const status = record.status === 'invalidated' || record.status === 'expired' ? record.status : 'live';
        const statusName = status === 'invalidated' ? translate('statusInvalidated') : status === 'expired' ? translate('statusExpired') : translate('statusLive');
        const statusClass = status === 'invalidated' ? 'engram-page-chip engram-page-chip-error' : status === 'expired' ? 'engram-page-chip engram-page-chip-warn' : null;
        const tags = Array.isArray(record.tags) ? record.tags : [];
        const foot = [
          ...tags.map(tag => h('span', { key: `tag-${String(tag)}`, className: 'engram-page-tag' }, `#${String(tag)}`)),
          h('span', { key: 'updated' }, `${translate('recordUpdated')} ${formatTimestamp(record.updatedAt)}`),
        ];
        if (typeof record.expiresAt === 'string' && record.expiresAt !== '') {
          foot.push(h('span', { key: 'expires' }, `${translate('recordExpires')} ${formatTimestamp(record.expiresAt)}`));
        }
        if (typeof record.invalidReason === 'string' && record.invalidReason !== '') {
          foot.push(h('span', { key: 'reason' }, `${translate('recordInvalidReason')} ${record.invalidReason}`));
        }
        return h('article', { key: `${String(record.id)}-${String(record.rev)}-${index}`, className: 'engram-page-card' },
          h('div', { className: 'engram-page-card-head' },
            h('span', { className: 'engram-page-chip' }, kindLabel(record.kind, translate)),
            h('span', { className: 'engram-page-chip engram-page-chip-scope' }, scopeLabel(record.scope, translate)),
            statusClass === null ? null : h('span', { className: statusClass }, statusName),
            h('span', { className: 'engram-page-importance' }, `${translate('recordImportance')} ${Number(record.importance) || 0}`),
            h('span', { className: 'engram-page-card-id' }, `${String(record.id)}@${String(record.rev)}`)),
          h('p', { className: 'engram-page-card-content' }, typeof record.content === 'string' ? record.content : ''),
          h('div', { className: 'engram-page-card-foot' }, ...foot));
      };

      let content;
      if ((loading === true || busy === true) && !hasData) {
        content = h('div', { className: 'engram-page-state', role: 'status' }, translate('panelLoading'));
      } else if (error !== null && !hasData) {
        content = h('div', { className: 'engram-page-state engram-page-state-error', role: 'alert' },
          h('strong', null, translate('panelLoadFailed')),
          h('span', null, memoryPageError(error, translate)),
          h('button', { type: 'button', className: 'engram-page-btn', onClick: retry }, translate('panelRetry')));
      } else if (!hasData) {
        content = h('div', { className: 'engram-page-state', role: 'status' }, translate('panelLoading'));
      } else if (items.length === 0) {
        content = filtersActive
          ? h('div', { className: 'engram-page-state' },
              h('strong', null, translate('panelEmpty')),
              h('span', null, translate('panelEmptyFilteredHint')),
              h('button', { type: 'button', className: 'engram-page-btn', onClick: clearFilters }, translate('panelClear')))
          : h('div', { className: 'engram-page-state' },
              h('strong', null, translate('panelEmptyNone')),
              h('span', null, translate('panelEmptyHint')));
      } else {
        content = h('div', { className: 'engram-page-list' }, ...items.map(renderRecord));
      }

      const errorBanner = error !== null && hasData
        ? h('div', { className: 'engram-page-banner', role: 'alert' },
            h('span', null, memoryPageError(error, translate)),
            h('button', { type: 'button', className: 'engram-page-btn', onClick: retry }, translate('panelRetry')))
        : null;

      const resultBar = hasData
        ? h('div', { className: 'engram-page-resultbar', role: 'status', 'aria-live': 'polite' },
            h('span', null, `${translate('matched')}: ${Number(data.matched) || 0}`),
            refreshing === true ? h('span', null, translate('panelRefreshing')) : null)
        : null;

      const loadMoreRow = hasData && data.hasMore === true
        ? h('div', { className: 'engram-page-more' },
            h('button', { type: 'button', className: 'engram-page-btn', disabled: loadingMore === true || busy === true, onClick: loadMore },
              loadingMore === true ? translate('panelLoadingMore') : translate('panelLoadMore')),
            moreError !== null ? h('span', { className: 'engram-page-note', role: 'alert' }, memoryPageError(moreError, translate)) : null)
        : null;

      const header = h('header', { className: 'engram-page-head' },
        h('div', null,
          h('div', { className: 'engram-page-title-row' },
            h('span', { className: 'engram-page-logo', 'aria-hidden': 'true' }, h(MemoryGlyph, { size: 20 })),
            h('h2', { className: 'engram-page-title' }, translate('panelTitle'))),
          h('p', { className: 'engram-page-intro' }, translate('panelIntro'))),
        h('button', { type: 'button', className: 'engram-page-btn', disabled: busy, onClick: retry },
          refreshLabel));

      return h('div', { className: 'engram-page' },
        h('style', null, PANEL_CSS),
        h('div', { className: 'engram-page-inner' },
          header,
          overviewLabel,
          stats,
          subStats,
          toolbar,
          resultBar,
          errorBanner,
          content,
          loadMoreRow,
          h('p', { className: 'engram-page-note' }, translate('panelReadOnlyNote'))));
    }

    var inject = ['slots', 'locale', 'configForms'];

    function apply(ctx) {
      ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'dshmem: dictionaries');
      const t = ctx.locale.bind(NS);
      fallbackTranslate = t;
      // Connection is optional for the plugin: the config card and turn-tail
      // card work without it, and the memory page reports a retryable error.
      const getConnection = () => (typeof ctx.get === 'function' ? ctx.get('connection') : undefined);
      const ownForm = ctx.configForms.get(NS);
      const mirror = ctx.configForms.describe();
      const renderCard = (props) => {
        const translate = typeof props?.t === 'function' ? props.t : t;
        if (props?.view === 'summary') return translate('intro');
        // DSH 0.3.0 supplies a ConfigPageForm for the row page; the bundle page
        // has no namespace of its own, so keep the plugin-owned form fallback.
        const form = ownerFormSource(props?.form) ?? ownForm;
        return h(SettingsCard, { t: translate, form, mirror });
      };
      // Configuration slots are keyed by the bundle package name in 0.3.0
      // (`dsh-engram`); installations whose dependency alias is still `dshmem`
      // dispatch the legacy key, so both are registered.
      const cardKeys = [
        { slot: 'plugins.bundle.config', key: PKG },
        { slot: 'plugins.bundle.config', key: NS },
        { slot: 'plugins.row.config', key: `${PKG}#${NS}` },
        { slot: 'plugins.row.config', key: `${NS}#${NS}` },
      ];
      for (const entry of cardKeys) {
        ctx.effect(() => ctx.slots.inject(entry.slot, () => ctx.slots.register(
          { name: entry.slot, key: entry.key },
          renderCard,
        )), `dshmem: ${entry.slot} ${entry.key}`);
      }
      const MemoryViewTail = props => {
        const translate = typeof props?.t === 'function' ? props.t : t;
        const direct = readMemoryEntry(props);
        if (direct !== null) return h(MemoryCard, { view: direct.view, text: direct.text, t: translate });
        if (typeof props?.useChat === 'function') return h(ChatMemoryViewTail, { ...props, t: translate });
        return null;
      };
      ctx.effect(() => {
        try {
          return ctx.slots.inject('conversation.chat.turnTail', () => ctx.slots.register(
            { name: 'conversation.chat.turnTail', id: 'dshmem-turn-view', order: 90, locale: NS },
            MemoryViewTail,
          ));
        } catch {
          // Older shells may not declare the turn-tail slot; the card still works.
          return () => {};
        }
      }, 'dshmem: turn memory view');
      const MemoryPanelPage = props => {
        const translate = typeof props?.t === 'function' ? props.t : t;
        return h(MemoryPanel, { ...props, t: translate, connection: getConnection() });
      };
      ctx.effect(() => {
        try {
          return ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
            name: 'sidebar.panellist',
            id: PANEL_ID,
            order: 35,
            label: () => t('panelLabel'),
            locale: NS,
          }, MemoryPanelIcon));
        } catch {
          return () => {};
        }
      }, 'dshmem: memory panel icon');
      ctx.effect(() => {
        try {
          return ctx.slots.inject('main', () => ctx.slots.register({
            name: 'main',
            key: PANEL_ID,
            locale: NS,
          }, MemoryPanelPage));
        } catch {
          return () => {};
        }
      }, 'dshmem: memory panel page');
    }

    exports.apply = apply;
    exports.inject = inject;
    return module.exports;
  },
});
