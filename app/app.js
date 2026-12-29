(() => {
  'use strict';

  const STATE_FILE = 'novel-memory-tree-state.json';
  const STORAGE_KEY = 'novel_memory_tree_v1';
  const EXPORT_FILE = 'novel-memory-tree-export.json';

  let state = {
    books: [],
    currentId: '',
    snapshots: {},
    settings: { recentTurns: 6, maxPromptChars: 40000, writeReasoning: false, theme: 'light' },
  };
  let desktopTab = 'tree';
  let mobileTab = 'write';
  let sentenceModeMsgId = null;
  let curSel = { msgId: null, quote: '' };
  let activeCallId = null;
  let hostCapabilities = { available: false, reasoning: false, inCherry: false };

  const $ = (id) => document.getElementById(id);
  const gid = (p = 'id') => `${p}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  const esc = (s) =>
    String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function toast(msg, ms = 2600) {
    const el = $('toast');
    el.textContent = msg;
    el.style.display = 'block';
    clearTimeout(el._t);
    el._t = setTimeout(() => (el.style.display = 'none'), ms);
  }

  function encodeBase64(str) {
    const bytes = new TextEncoder().encode(str);
    let bin = '';
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
    }
    return btoa(bin);
  }

  function decodeBase64(b64) {
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  }

  function hasCherry() {
    return typeof window !== 'undefined' && typeof window.cherry === 'object' && window.cherry !== null;
  }

  async function loadPersisted() {
    if (hasCherry()) {
      try {
        if (window.cherry.file?.load) {
          const { data } = await window.cherry.file.load(STATE_FILE);
          if (data) return JSON.parse(decodeBase64(data));
        }
      } catch {
        // fallback to storage
      }
      try {
        if (window.cherry.storage?.get) {
          const { value } = await window.cherry.storage.get(STORAGE_KEY);
          if (value) return JSON.parse(value);
        }
      } catch {
        // fallback to localStorage
      }
    }
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) return JSON.parse(raw);
    } catch {
      // ignore
    }
    return null;
  }

  async function savePersisted() {
    const b = curBook();
    if (b) b.updatedAt = new Date().toISOString();
    const json = JSON.stringify(state);
    let saved = false;
    if (hasCherry()) {
      try {
        if (window.cherry.file?.save) {
          await window.cherry.file.save(STATE_FILE, encodeBase64(json));
          saved = true;
        }
      } catch {
        // fallback
      }
      if (!saved) {
        try {
          if (window.cherry.storage?.set) {
            await window.cherry.storage.set(STORAGE_KEY, json);
            saved = true;
          }
        } catch {
          // fallback
        }
      }
    }
    try {
      localStorage.setItem(STORAGE_KEY, json);
    } catch {
      // ignore
    }
    renderTopStats();
  }

  function starterBook(title = '我的第一本小说', genre = '通用长篇') {
    const now = new Date().toISOString();
    return {
      id: gid('book'),
      title,
      genre,
      createdAt: now,
      updatedAt: now,
      counters: { draftsSinceLastThink: 0, totalCalls: 0 },
      sliders: [
        { id: 'sl_len', label: '目标单次篇幅（字）', value: 1800, min: 300, max: 6000, step: 100, locked: false, note: '字数多少完全由你定' },
        { id: 'sl_detail', label: '有效画面与细节密度', value: 6, min: 1, max: 10, step: 1, locked: false, note: '写感官后果，不堆废话形容词' },
        { id: 'sl_subtext', label: '对话潜台词与拉扯感', value: 7, min: 1, max: 10, step: 1, locked: false, note: '少直白摊牌，多动作留白' },
        { id: 'sl_pace', label: '叙事推进节奏', value: 6, min: 1, max: 10, step: 1, locked: false, note: '1=慢热铺垫，10=快节奏冲突' },
      ],
      nodes: [
        {
          id: 'root_style',
          parentId: null,
          zone: 'trunk',
          category: '主干风格',
          title: '唯一读者与审美总纲',
          content: '本书唯一受众是作者本人。一切文风、节奏与篇幅服务于作者个人口味；硬设定和禁用雷区绝对不可违背。',
          weight: 10,
          locked: true,
          status: 'active',
          createdAt: now,
        },
        {
          id: 'root_plot',
          parentId: null,
          zone: 'trunk',
          category: '剧情正史',
          title: '故事主线与已发生正史',
          content: '（只放作者亲自确认过的正史事实与伏笔；AI 严禁擅自修改或否定前言。）',
          weight: 10,
          locked: true,
          status: 'active',
          createdAt: now,
        },
        {
          id: 'root_char',
          parentId: null,
          zone: 'trunk',
          category: '人物与关系',
          title: '核心人物档案与底线',
          content: '（填写主角与配角性格、说话口癖、不可 OOC 底线。）',
          weight: 9,
          locked: true,
          status: 'active',
          createdAt: now,
        },
        {
          id: 'root_rule',
          parentId: null,
          zone: 'trunk',
          category: '写法禁令与雷区',
          title: '明确厌恶与必避写法',
          content: '拒绝一拳一脚报招式菜单般的机械流程描写；要写受力反馈、环境变化、心理暗涌与节奏顿挫。',
          weight: 9,
          locked: true,
          status: 'active',
          createdAt: now,
        },
      ],
      prunedBlacklist: [],
      worldbook: [
        {
          id: gid('wb'),
          name: '示例：酒馆式世界书词条',
          keywords: '',
          always: false,
          weight: 8,
          status: 'disabled',
          content: '填入世界背景、地理势力、力量规则；填逗号分隔触发词后，只有对话提到这些词才会自动注入。',
          updatedAt: now,
        },
      ],
      references: [],
      messages: [],
      pendingDrafts: [],
    };
  }

  function curBook() {
    return state.books.find((b) => b.id === state.currentId) || state.books[0];
  }

  function makeSnapshot(book, reason = '自动快照') {
    state.snapshots[book.id] = state.snapshots[book.id] || [];
    state.snapshots[book.id].unshift({
      snapId: gid('sn'),
      reason,
      createdAt: new Date().toISOString(),
      data: JSON.parse(
        JSON.stringify({
          nodes: book.nodes,
          prunedBlacklist: book.prunedBlacklist,
          worldbook: book.worldbook,
          references: book.references,
          sliders: book.sliders,
        })
      ),
    });
    if (state.snapshots[book.id].length > 25) state.snapshots[book.id].length = 25;
  }

  function matchKw(kwStr, haystack) {
    if (!kwStr || !kwStr.trim()) return false;
    const low = haystack.toLowerCase();
    return kwStr
      .split(/[,，、;；\n]+/)
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean)
      .some((k) => low.includes(k));
  }

  function buildInjectedMessages(book, userPrompt) {
    const recentTurns = state.settings?.recentTurns || 6;
    const maxChars = state.settings?.maxPromptChars || 40000;
    const recent = (book.messages || []).slice(-Math.max(0, recentTurns * 2));
    const haystack = [userPrompt || '', ...recent.map((m) => m.content || '')].join('\n');

    const parts = [
      `你是《${book.title}》（题材：${book.genre || '通用'}）的专属小说创作搭档。`,
      '【铁律】以下“主干正史树”与“已启用世界书”均由作者亲自锁定，严禁否定前言、修改设定或吃书。平时只输出正文，不要擅自输出反思或改树。',
    ];
    const summary = { trunk: 0, branch: 0, wb: [], refs: [], blacklist: 0 };

    if (book.sliders?.length) {
      parts.push(
        '\n## 写作控制滑块（作者自控）\n' +
          book.sliders.map((s) => `- ${s.label}：${s.value}${s.locked ? ' [锁定]' : ''}${s.note ? `（${s.note}）` : ''}`).join('\n')
      );
    }

    const active = (book.nodes || []).filter((n) => n.status === 'active');
    const trunks = active.filter((n) => n.zone === 'trunk').sort((a, b) => (b.weight || 0) - (a.weight || 0));
    const branches = active.filter((n) => n.zone !== 'trunk').sort((a, b) => (b.weight || 0) - (a.weight || 0));
    if (trunks.length) {
      summary.trunk = trunks.length;
      parts.push(
        '\n## 主干正史树（不可违背）\n' +
          trunks.map((n) => `### [权重${n.weight || 9}${n.locked ? '·🔒' : ''}] (${n.category || ''}) ${n.title}\n${n.content}`).join('\n\n')
      );
    }
    if (branches.length) {
      summary.branch = branches.length;
      parts.push(
        '\n## 已确认延伸枝干\n' + branches.map((n) => `- [权重${n.weight || 7}] **${n.title}**：${n.content}`).join('\n')
      );
    }

    const refs = (book.references || [])
      .filter((r) => r.enabled && (r.always || matchKw(r.keywords, haystack)))
      .sort((a, b) => (b.weight || 0) - (a.weight || 0));
    if (refs.length) {
      summary.refs = refs.map((r) => r.title);
      const tl = { chat: '其他AI优质对话', article: '优秀文章/样章', instruction: '高权重指令' };
      parts.push(
        '\n## 高权重外部参考资料（必须重点对齐）\n' +
          refs.map((r) => `### [权重${r.weight || 9}·${tl[r.type] || r.type}] ${r.title}\n${r.content}`).join('\n\n')
      );
    }

    const wbs = (book.worldbook || [])
      .filter((w) => w.status === 'active' && (w.always || matchKw(w.keywords, haystack)))
      .sort((a, b) => (b.weight || 0) - (a.weight || 0));
    if (wbs.length) {
      summary.wb = wbs.map((w) => w.name);
      parts.push('\n## 世界书（命中背景词条）\n' + wbs.map((w) => `### [权重${w.weight || 8}] ${w.name}\n${w.content}`).join('\n\n'));
    }

    if (book.prunedBlacklist?.length) {
      summary.blacklist = book.prunedBlacklist.length;
      parts.push(
        '\n## 已被作者剪枝拉黑（严禁重提或再犯）\n' +
          book.prunedBlacklist.slice(0, 20).map((p) => `- ${p.title}（${p.reason || '不合口味'}）`).join('\n')
      );
    }

    let sys = parts.join('\n');
    if (sys.length > maxChars) sys = sys.slice(0, maxChars) + '\n\n[注：超出设定字数预算，已截断尾部]';

    const messages = [{ role: 'system', content: sys }];
    for (const m of recent) {
      let t = m.content || '';
      if (m.userNote?.trim()) t += `\n\n[作者文末批注]：${m.userNote.trim()}`;
      if (m.annotations?.length) {
        t +=
          '\n\n[作者框选批注]：\n' +
          m.annotations.map((a) => `- ${a.sentiment === 'good' ? '好' : '差'}：「${a.quote}」→ ${a.note}`).join('\n');
      }
      messages.push({ role: m.role === 'assistant' ? 'assistant' : 'user', content: t });
    }
    if (userPrompt?.trim()) messages.push({ role: 'user', content: userPrompt.trim() });
    return { messages, summary, sysChars: sys.length };
  }

  function extractJsonBlock(text) {
    if (!text) return null;
    const f = text.match(/```json\s*([\s\S]*?)```/i);
    const cands = [];
    if (f) cands.push(f[1].trim());
    const a = text.indexOf('{');
    const b = text.lastIndexOf('}');
    if (a !== -1 && b > a) cands.push(text.slice(a, b + 1));
    for (const c of cands) {
      try {
        return JSON.parse(c);
      } catch {
        // next
      }
    }
    return null;
  }

  function setBusy(busy) {
    $('loading-bar').style.display = busy ? 'block' : 'none';
    $('btn-send').disabled = busy;
    $('btn-deep').disabled = busy;
    $('btn-stop').style.display = busy ? 'inline-block' : 'none';
  }

  async function runCherryAI(messages, { wantReasoning = false, onStream = null } = {}) {
    if (!hasCherry() || !window.cherry.ai?.chat) {
      throw new Error('请在 Cherry Studio（电脑版或手机版）的小程序页面内安装并运行本插件，即可直接调用已配置的模型。');
    }
    const caps = await window.cherry.ai.getCapabilities({ model: 'default' });
    if (!caps?.available) {
      throw new Error('当前没有可用的默认模型，请先在 Cherry Studio 设置中配置默认模型（如【AS】哈基米4he）。');
    }
    const callId = gid('call');
    activeCallId = callId;
    let output = '';
    try {
      await window.cherry.ai.chat(
        {
          model: 'default',
          reasoning: wantReasoning && caps.reasoning ? 'on' : 'off',
          messages,
        },
        {
          callId,
          onChunk: (chunk) => {
            output += chunk;
            if (onStream) onStream(output);
          },
        }
      );
      return output;
    } finally {
      if (activeCallId === callId) activeCallId = null;
    }
  }

  async function cancelActiveAI() {
    if (!activeCallId) return;
    const id = activeCallId;
    activeCallId = null;
    try {
      await window.cherry?.ai?.cancel?.(id);
    } catch {
      // ignore
    }
    setBusy(false);
    toast('已停止本次生成');
  }

  // Selection dock (works cleanly on Desktop + Xiaomi Android browsers)
  document.addEventListener('selectionchange', () => {
    const sel = window.getSelection();
    const txt = sel ? sel.toString().trim() : '';
    if (!txt || txt.length < 2) return;
    const node = sel.anchorNode?.nodeType === 3 ? sel.anchorNode.parentElement : sel.anchorNode;
    const msgEl = node?.closest?.('.msg');
    if (!msgEl) return;
    curSel = { msgId: msgEl.dataset.id, quote: txt };
    $('sel-preview').textContent = `已选：「${txt}」`;
    $('sel-dock').style.display = 'flex';
  });

  function clearSelDock() {
    $('sel-dock').style.display = 'none';
    try {
      window.getSelection()?.removeAllRanges();
    } catch {
      // ignore
    }
  }

  function renderTopStats() {
    const b = curBook();
    if (!b) return;
    $('book-select').innerHTML = state.books
      .map((x) => `<option value="${esc(x.id)}" ${x.id === b.id ? 'selected' : ''}>${esc(x.title)}</option>`)
      .join('');
    const c = b.counters || { totalCalls: 0, draftsSinceLastThink: 0 };
    $('stat-pill').textContent = `已调 ${c.totalCalls || 0} 次 · 暂定 ${c.draftsSinceLastThink || 0} 篇`;
    const pn = (b.pendingDrafts || []).length;
    $('pending-badge').textContent = pn;
    $('pending-badge').style.display = pn > 0 ? 'inline-block' : 'none';
    $('mob-badge').textContent = pn;
    $('mob-badge').style.display = pn > 0 ? 'inline-block' : 'none';
  }

  function renderChat() {
    const b = curBook();
    const list = $('chat-list');
    if (!b || !(b.messages || []).length) {
      list.innerHTML = `<div class="empty">
        <img src="./icon.png" alt="" class="empty-icon" />
        <div class="empty-title">小说记忆树工坊</div>
        <div>直接调用你在 Cherry Studio 中配置好的默认模型，无需重复填 API Key。<br>
        • <b>平时发送写作</b>：只消耗 <b>1 次</b>请求，绝不偷偷后台思考；<br>
        • <b>👍 / 👎 / 框选 / ✂️点句批注 / 文末续写</b>：完全 <b>0 次请求</b>；<br>
        • 攒够后点右上角 <b>「🧠 深度反思 (1次)」</b>，一次输出病根 + 全文排查 + 2+2 枝芽 + 世界书草案，全部先落入 <b>「✅ 待确认」</b> 等你点确定。</div>
      </div>`;
      return;
    }
    list.innerHTML = b.messages
      .map((m, idx) => {
        const isAi = m.role === 'assistant';
        const inSent = sentenceModeMsgId === m.id;
        const bodyHtml = inSent
          ? `<div class="note-box" style="margin-bottom:6px;color:var(--accent)">👆 点击任意一句即可记“好/差”批注（适合手机单手操作）：</div>` +
            String(m.content || '')
              .split(/(?<=[。！？!?…\n])/)
              .map((s) => s.trim())
              .filter((s) => s.length >= 2)
              .map((s) => `<span class="sent-chip" data-act="pick-sent" data-id="${m.id}">${esc(s)}</span>`)
              .join('')
          : `<div class="msg-body">${esc(m.content)}</div>`;
        const anns = (m.annotations || [])
          .map(
            (a, ai) => `<div class="ann-item ${a.sentiment}">
              <div><b>${a.sentiment === 'good' ? '👍好' : '👎差'}</b>：「${esc(a.quote.slice(0, 90))}${a.quote.length > 90 ? '…' : ''}」→ ${esc(a.note)}</div>
              <button class="btn-sm btn-ghost" data-act="del-ann" data-id="${m.id}" data-idx="${ai}">✕</button>
            </div>`
          )
          .join('');
        const note = m.userNote?.trim() ? `<div class="note-box"><b style="color:var(--warn)">作者文末补充/批评：</b>${esc(m.userNote)}</div>` : '';
        const inj = m.injectedSummary
          ? `<span class="tag">主干${m.injectedSummary.trunk}·枝${m.injectedSummary.branch}·书${m.injectedSummary.wb.length}·参${m.injectedSummary.refs.length}</span>`
          : '';
        return `<div class="msg ${m.role}" data-id="${m.id}">
          <div class="msg-head"><span>${isAi ? 'AI 正文' : `作者指令 #${idx + 1}`}</span>${inj}</div>
          ${bodyHtml}${anns}${note}
          <div class="msg-actions">
            <button class="btn-sm ${m.vote === 'up' ? 'active-up' : ''}" data-act="vote" data-id="${m.id}" data-val="up">👍</button>
            <button class="btn-sm ${m.vote === 'down' ? 'active-down' : ''}" data-act="vote" data-id="${m.id}" data-val="down">👎</button>
            <button class="btn-sm" data-act="sent-mode" data-id="${m.id}">${inSent ? '退出点句' : '✂️ 点句批注'}</button>
            <button class="btn-sm" data-act="edit-msg" data-id="${m.id}">✏️ 改/续写</button>
            ${isAi ? `<button class="btn-sm" data-act="to-ref" data-id="${m.id}">⭐ 存样章</button>` : ''}
            ${isAi ? `<button class="btn-sm btn-warn" data-act="deep-one" data-id="${m.id}">🧠 分析(1次)</button>` : ''}
            <button class="btn-sm btn-ghost" data-act="del-msg" data-id="${m.id}">🗑</button>
          </div>
        </div>`;
      })
      .join('');
  }

  function renderTreeNode(node, byParent) {
    const kids = byParent.get(node.id) || [];
    const isTrunk = node.zone === 'trunk';
    return `<div class="card ${isTrunk ? 'trunk' : 'branch'}">
      <div class="card-head">
        <span class="tag ${isTrunk ? 'lock' : 'accent'}">${isTrunk ? '主干正史' : '延伸枝干'}</span>
        ${node.locked ? '<span class="tag lock">🔒</span>' : ''}
        <span class="tag">权重 ${node.weight ?? 7}</span>
        ${node.category ? `<span class="tag">${esc(node.category)}</span>` : ''}
        <span class="card-title">${esc(node.title)}</span>
      </div>
      <div class="card-body">${esc(node.content)}</div>
      <div class="btn-row">
        <button class="btn-sm" data-act="edit-node" data-id="${node.id}">✏️ 修改</button>
        <button class="btn-sm" data-act="add-child" data-id="${node.id}">➕ 子枝干</button>
        <button class="btn-sm btn-warn" data-act="expand-node" data-id="${node.id}">🌳 AI扩展(1次)</button>
        <button class="btn-sm" data-act="lock-node" data-id="${node.id}">${node.locked ? '🔓解锁' : '🔒锁定'}</button>
        <button class="btn-sm btn-bad" data-act="prune-node" data-id="${node.id}">✂️ 剪枝</button>
      </div>
    </div>${kids.length ? `<div class="children">${kids.map((k) => renderTreeNode(k, byParent)).join('')}</div>` : ''}`;
  }

  function renderRightTab() {
    const b = curBook();
    const body = $('tab-body');
    if (!b) return;
    const activeTab = window.innerWidth <= 860 && mobileTab === 'more' ? 'more' : desktopTab;

    if (activeTab === 'tree') {
      const act = (b.nodes || []).filter((n) => n.status === 'active');
      const ids = new Set(act.map((n) => n.id));
      const byParent = new Map();
      const roots = [];
      for (const n of act) {
        if (n.parentId && ids.has(n.parentId)) {
          byParent.set(n.parentId, [...(byParent.get(n.parentId) || []), n]);
        } else roots.push(n);
      }
      const bl = (b.prunedBlacklist || []).length
        ? `<div class="sec-bar" style="margin-top:16px"><span class="sec-title">✂️ 剪枝黑名单（AI 严禁重提）</span></div>` +
          b.prunedBlacklist
            .map(
              (p, i) => `<div class="card bad">
              <div style="display:flex;justify-content:space-between;align-items:center"><b>${esc(p.title)}</b><button class="btn-sm btn-ghost" data-act="del-bl" data-idx="${i}">移除</button></div>
              <div style="font-size:12px;color:var(--muted)">原因：${esc(p.reason || '')}</div>
            </div>`
            )
            .join('')
        : '';
      body.innerHTML = `<div class="sec-bar">
          <span class="sec-title">只归你修剪；AI 严禁擅改或否定前言</span>
          <div class="btn-row">
            <button class="btn-sm btn-ok" data-act="new-trunk">+ 主干</button>
            <button class="btn-sm" data-act="new-branch">+ 枝干</button>
          </div>
        </div>${roots.map((r) => renderTreeNode(r, byParent)).join('')}${bl}`;
    } else if (activeTab === 'pending') {
      const list = b.pendingDrafts || [];
      if (!list.length) {
        body.innerHTML = `<div class="empty">暂无待确认草案。<br><br>点击 <b>「🧠 深度反思(1次)」</b>、<b>「🌳 AI扩展(1次)」</b> 或 <b>「📖 AI扩写世界书(1次)」</b> 后，AI 的全部建议都会先落在这里等你点确定。</div>`;
        return;
      }
      body.innerHTML =
        `<div class="sec-bar"><span class="sec-title">待你拍板的草案（共 ${list.length} 条；确认前自动备份快照）</span></div>` +
        list
          .map(
            (d) => `<div class="card ${d.kind === 'worldbook' ? 'wb' : d.kind === 'report' ? 'report' : 'branch'}">
            <div><span class="tag">${d.kind === 'worldbook' ? '世界书草案' : d.kind === 'report' ? '深度复盘报告' : '枝干/记忆草案'}</span> <b>${esc(d.title || d.name || '')}</b></div>
            ${d.keywords ? `<div style="font-size:12px;color:var(--muted)">触发词：${esc(d.keywords)}</div>` : ''}
            <div class="card-body">${esc(d.content)}</div>
            <div class="btn-row">
              ${d.kind === 'branch' ? `<button class="btn-sm btn-ok" data-act="approve" data-id="${d.id}" data-zone="branch">✅ 加入枝干</button><button class="btn-sm btn-warn" data-act="approve" data-id="${d.id}" data-zone="trunk">🔒 升格主干</button>` : ''}
              ${d.kind === 'worldbook' ? `<button class="btn-sm btn-ok" data-act="approve" data-id="${d.id}" data-zone="wb">✅ 启用世界书</button>` : ''}
              ${d.kind === 'report' ? `<button class="btn-sm btn-ok" data-act="approve" data-id="${d.id}" data-zone="ref">✅ 存参考库</button>` : ''}
              ${d.raw ? `<button class="btn-sm" data-act="view-raw" data-id="${d.id}">原始输出</button>` : ''}
              <button class="btn-sm" data-act="reject" data-id="${d.id}" data-bl="0">丢弃</button>
              <button class="btn-sm btn-bad" data-act="reject" data-id="${d.id}" data-bl="1">✂️ 剪掉拉黑</button>
            </div>
          </div>`
          )
          .join('');
    } else if (activeTab === 'wb') {
      const list = b.worldbook || [];
      body.innerHTML =
        `<div class="sec-bar"><span class="sec-title">酒馆式世界书（命中关键词才自动注入）</span>
          <div class="btn-row"><button class="btn-sm btn-ok" data-act="new-wb">+ 新增</button><button class="btn-sm btn-warn" data-act="expand-wb">📖 AI扩写(1次)</button></div></div>` +
        (list
          .map(
            (w) => `<div class="card ${w.status === 'active' ? 'wb' : ''}">
            <div><span class="tag ${w.status === 'active' ? 'ok' : ''}">${w.status === 'active' ? '已启用' : '停用'}</span> <span class="tag">${w.always ? '常驻' : '关键词'}</span> <span class="tag">权重 ${w.weight || 8}</span> <b>${esc(w.name)}</b></div>
            ${w.keywords ? `<div style="font-size:12px;color:var(--muted)">触发词：${esc(w.keywords)}</div>` : ''}
            <div class="card-body">${esc(w.content)}</div>
            <div class="btn-row">
              <button class="btn-sm" data-act="toggle-wb" data-id="${w.id}">${w.status === 'active' ? '停用' : '启用'}</button>
              <button class="btn-sm" data-act="edit-wb" data-id="${w.id}">✏️ 修改</button>
              <button class="btn-sm btn-ghost" data-act="del-wb" data-id="${w.id}">🗑</button>
            </div>
          </div>`
          )
          .join('') || '<div class="empty">暂无世界书词条</div>');
    } else if (activeTab === 'refs' || activeTab === 'more') {
      const tl = { chat: '其他AI聊天', article: '优秀文章样章', instruction: '高权指令' };
      const refsHtml =
        `<div class="sec-bar"><span class="sec-title">📚 高权重外部参考（其他AI聊天/优秀文章/核心指令）</span><button class="btn-sm btn-ok" data-act="new-ref">+ 粘贴参考</button></div>` +
        ((b.references || [])
          .map(
            (r) => `<div class="card ${r.enabled ? 'wb' : ''}">
            <div><span class="tag ${r.enabled ? 'ok' : ''}">${r.enabled ? '注入中' : '停用'}</span> <span class="tag purple">${tl[r.type] || r.type}</span> <span class="tag">权重 ${r.weight || 9}</span> <b>${esc(r.title)}</b></div>
            <div class="card-body">${esc(r.content.slice(0, 220))}${r.content.length > 220 ? '…' : ''}</div>
            <div class="btn-row">
              <button class="btn-sm" data-act="toggle-ref" data-id="${r.id}">${r.enabled ? '停用' : '启用'}</button>
              <button class="btn-sm" data-act="edit-ref" data-id="${r.id}">✏️ 修改</button>
              <button class="btn-sm btn-ghost" data-act="del-ref" data-id="${r.id}">🗑</button>
            </div>
          </div>`
          )
          .join('') || '<div class="note-box">暂无外部参考</div>');
      if (activeTab === 'refs') {
        body.innerHTML = refsHtml;
      } else {
        body.innerHTML = refsHtml + '<div style="height:14px"></div>' + buildMetaHtml(b);
      }
    } else if (activeTab === 'meta') {
      body.innerHTML = buildMetaHtml(b);
    }
  }

  function buildMetaHtml(b) {
    const snaps = state.snapshots[b.id] || [];
    const sliders = (b.sliders || [])
      .map(
        (s, i) => `<div class="card">
        <div style="display:flex;justify-content:space-between;align-items:center">
          <b>${esc(s.label)}</b>
          <div class="btn-row"><span class="tag ${s.locked ? 'lock' : ''}" id="sv-${i}">${s.value}${s.locked ? ' 🔒' : ''}</span><button class="btn-sm btn-ghost" data-act="lock-sl" data-idx="${i}">${s.locked ? '解锁' : '锁定'}</button></div>
        </div>
        <input type="range" min="${s.min}" max="${s.max}" step="${s.step || 1}" value="${s.value}" ${s.locked ? 'disabled' : ''} data-sl="${i}" style="padding:0;border:none;margin-top:6px" />
        <div style="font-size:11px;color:var(--muted)">${esc(s.note || '')}</div>
      </div>`
      )
      .join('');
    const snapList =
      snaps
        .map(
          (s) => `<div class="card"><div style="display:flex;justify-content:space-between;align-items:center"><b>${esc(s.reason)}</b><button class="btn-sm btn-warn" data-act="restore-snap" data-id="${s.snapId}">↩ 回滚</button></div><div style="font-size:11px;color:var(--muted)">${new Date(s.createdAt).toLocaleString('zh-CN')}</div></div>`
        )
        .join('') || '<div class="note-box">暂无快照</div>';
    return `<div class="sec-bar"><span class="sec-title">🎚 作者自控篇幅与节奏滑块</span></div>${sliders}
      <div class="sec-bar" style="margin-top:14px"><span class="sec-title">💾 快照回滚与多端 JSON 备份</span>
        <div class="btn-row">
          <button class="btn-sm btn-ok" data-act="save-snap">+ 存快照</button>
          <button class="btn-sm btn-primary" data-act="export-json">📤 导出 JSON</button>
          <button class="btn-sm" data-act="import-json">📥 导入 JSON</button>
        </div>
      </div>${snapList}`;
  }

  function renderAll() {
    renderTopStats();
    renderChat();
    renderRightTab();
  }

  function switchDesktopTab(t) {
    desktopTab = t;
    document.querySelectorAll('#desktop-tabs .tab').forEach((el) => el.classList.toggle('active', el.dataset.tab === t));
    renderRightTab();
  }

  function switchMobileTab(t) {
    mobileTab = t;
    document.querySelectorAll('#mob-nav button').forEach((el) => el.classList.toggle('active', el.dataset.mt === t));
    const pw = $('pane-write');
    const pr = $('pane-right');
    if (t === 'write') {
      pw.classList.remove('mob-hide');
      pr.classList.add('mob-hide');
      renderChat();
    } else {
      pw.classList.add('mob-hide');
      pr.classList.remove('mob-hide');
      if (t !== 'more') desktopTab = t;
      renderRightTab();
    }
  }

  // Modal helpers
  function openModal(title, html, btns = []) {
    $('modal-title').textContent = title;
    $('modal-body').innerHTML = html;
    const foot = $('modal-foot');
    foot.innerHTML = '';
    for (const b of btns) {
      const el = document.createElement('button');
      el.textContent = b.label;
      el.className = b.cls || '';
      el.onclick = b.fn;
      foot.appendChild(el);
    }
    $('mask').classList.add('show');
  }
  function closeModal() {
    $('mask').classList.remove('show');
  }

  // Core AI single-request flows
  async function handleSendWrite() {
    if (activeCallId) return;
    const prompt = $('prompt-input').value.trim();
    if (!prompt) return toast('请先输入写作要求');
    const b = curBook();
    const built = buildInjectedMessages(b, prompt);
    const wantReasoning = $('chk-write-reasoning').checked;
    state.settings.writeReasoning = wantReasoning;

    const userMsg = { id: gid('m'), role: 'user', content: prompt, annotations: [], userNote: '' };
    const aiMsg = { id: gid('m'), role: 'assistant', content: '正在生成…', injectedSummary: built.summary, annotations: [], userNote: '' };
    b.messages.push(userMsg, aiMsg);
    $('prompt-input').value = '';
    renderChat();
    $('chat-list').scrollTop = 999999;

    setBusy(true);
    try {
      const out = await runCherryAI(built.messages, {
        wantReasoning,
        onStream: (partial) => {
          aiMsg.content = partial;
          const el = document.querySelector(`.msg[data-id="${aiMsg.id}"] .msg-body`);
          if (el) el.textContent = partial;
          $('chat-list').scrollTop = 999999;
        },
      });
      aiMsg.content = out || '（模型返回空内容）';
      b.counters.totalCalls = (b.counters.totalCalls || 0) + 1;
      b.counters.draftsSinceLastThink = (b.counters.draftsSinceLastThink || 0) + 1;
      await savePersisted();
      renderChat();
      toast('生成完成（消耗 1 次请求，未触发后台思考）');
    } catch (e) {
      aiMsg.content = `【调用失败】${e?.message || e}`;
      await savePersisted();
      renderChat();
      toast(e?.message || '调用失败', 4500);
    } finally {
      setBusy(false);
    }
  }

  function openDeepModal(targetMsgId) {
    openModal(targetMsgId ? '🧠 单条深度分析（1次请求）' : '🧠 全量深度反思与进化（1次请求）', `
      <div class="note-box" style="border-color:var(--warn)">
        仅消耗 <b>1 次</b> 请求，一次性详尽输出：① 底层病根（1+1→原理） ② 全文同类毛病排查 ③ 2+2 跨场景新枝芽 ④ 剧情/伏笔记忆 ⑤ 世界书补充草案 ⑥ 主干修剪建议。<br>
        <b>全部落入「✅ 待确认」，绝不私改你的主干树！</b>
      </div>
      <div class="field"><label>额外重点叮嘱（可选）</label><textarea id="da-ex" placeholder="例如：重点排查打斗和对话有没有机械流水账，顺便扩写相关势力世界书…"></textarea></div>
    `, [
      { label: '取消', fn: closeModal },
      {
        label: '发起 1 次深度思考',
        cls: 'btn-warn',
        fn: async () => {
          const extra = $('da-ex').value.trim();
          closeModal();
          await runDeepAnalyze(targetMsgId, extra);
        },
      },
    ]);
  }

  async function runDeepAnalyze(targetMsgId, extra) {
    const b = curBook();
    const msgs = targetMsgId
      ? b.messages.filter((m, i, a) => {
          const ti = a.findIndex((x) => x.id === targetMsgId);
          return ti === -1 || (i >= Math.max(0, ti - 6) && i <= ti);
        })
      : b.messages;
    if (!msgs.length) return toast('当前还没有可供分析的对话');

    const transcript = msgs
      .map((m, i) => {
        let s = `--- 第${i + 1}条 ${m.role === 'assistant' ? 'AI正文' : '作者'}${m.vote === 'up' ? ' [👍]' : m.vote === 'down' ? ' [👎]' : ''} ---\n${m.content}`;
        if (m.annotations?.length) {
          s += '\n【框选批注】:\n' + m.annotations.map((a) => `* (${a.sentiment === 'good' ? '好' : '差'})「${a.quote}」→ ${a.note}`).join('\n');
        }
        if (m.userNote?.trim()) s += `\n【作者文末批评】: ${m.userNote.trim()}`;
        return s;
      })
      .join('\n\n');

    const sys = `你是我的首席小说编辑与记忆树架构师。因为接口按次计费，请用这一次回复把所有分析极其详尽地写透！
【铁律】唯一读者是作者本人；严禁否定主干正史；严禁重提黑名单；必须做到举一反三（从1处批注挖底层病根、回扫全文同类问题、长出2+2新枝芽）。
回复末尾必须输出完整 \`\`\`json ... \`\`\`：
\`\`\`json
{
  "overallSummary":"总体深度复盘",
  "critiqueAnalysis":[{"quote":"","surfaceSymptom":"1+1表层","rootCause":"底层病根","howToFix":"具体改法与示范"}],
  "fullTextScan":[{"location":"","quote":"","issue":"同类毛病","suggestedRewrite":"示范改写"}],
  "plotMemoryDrafts":[{"category":"剧情事件","title":"","content":"","parentId":"root_plot","weight":8}],
  "branchDrafts":[{"title":"","category":"2+2枝芽","parentId":"root_style","content":"","weight":7,"why":""}],
  "worldbookDrafts":[{"name":"","keywords":"","always":false,"weight":8,"content":""}],
  "trunkSuggestions":[{"targetNodeId":"","suggestion":""}]
}
\`\`\``;
    const usr = `## 主干正史（只读，禁否定）\n${b.nodes.filter((n) => n.status === 'active').map((n) => `[${n.id}] ${n.title}: ${n.content}`).join('\n')}\n\n## 剪枝黑名单（禁重提）\n${(b.prunedBlacklist || []).map((p) => `${p.title}(${p.reason || ''})`).join('；') || '无'}\n\n## 对话与批注全文\n${transcript}\n\n${extra ? `## 作者额外叮嘱\n${extra}` : ''}`;

    const liveDraft = { id: gid('d'), kind: 'report', title: '深度反思进行中（实时流式输出）…', content: '正在思考…', raw: '' };
    b.pendingDrafts.unshift(liveDraft);
    switchDesktopTab('pending');
    if (window.innerWidth <= 860) switchMobileTab('pending');
    setBusy(true);

    try {
      const out = await runCherryAI(
        [
          { role: 'system', content: sys },
          { role: 'user', content: usr },
        ],
        {
          wantReasoning: true,
          onStream: (partial) => {
            liveDraft.content = partial;
            liveDraft.raw = partial;
            const firstBody = document.querySelector('#tab-body .card .card-body');
            if (firstBody) firstBody.textContent = partial;
          },
        }
      );
      // Replace live placeholder with parsed structured drafts
      const idx = b.pendingDrafts.findIndex((x) => x.id === liveDraft.id);
      if (idx !== -1) b.pendingDrafts.splice(idx, 1);

      const p = extractJsonBlock(out);
      const created = [];
      if (p && typeof p === 'object') {
        for (const x of p.plotMemoryDrafts || []) created.push({ id: gid('d'), kind: 'branch', category: x.category || '剧情记忆', title: x.title || '剧情记忆', content: x.content || '', parentId: x.parentId || 'root_plot', weight: Number(x.weight) || 8 });
        for (const x of p.branchDrafts || []) created.push({ id: gid('d'), kind: 'branch', category: x.category || '2+2枝芽', title: x.title || '延伸枝芽', content: (x.content || '') + (x.why ? `\n【推导】${x.why}` : ''), parentId: x.parentId || 'root_style', weight: Number(x.weight) || 7 });
        for (const x of p.worldbookDrafts || []) created.push({ id: gid('d'), kind: 'worldbook', name: x.name || '世界书词条', keywords: x.keywords || '', always: Boolean(x.always), weight: Number(x.weight) || 8, content: x.content || '' });
        const rep = [
          p.overallSummary ? `【总体复盘】\n${p.overallSummary}` : '',
          (p.critiqueAnalysis || []).map((c, i) => `【批评病根 ${i + 1}】「${c.quote || ''}」\n表层：${c.surfaceSymptom || ''}\n病根：${c.rootCause || ''}\n改法：${c.howToFix || ''}`).join('\n\n'),
          (p.fullTextScan || []).map((s, i) => `【全文同类排查 ${i + 1}】${s.location || ''}「${s.quote || ''}」\n问题：${s.issue || ''}\n示范：${s.suggestedRewrite || ''}`).join('\n\n'),
          (p.trunkSuggestions || []).map((t) => `【主干建议】${t.targetNodeId || ''}：${t.suggestion || ''}`).join('\n'),
        ].filter(Boolean).join('\n\n---\n\n');
        created.unshift({ id: gid('d'), kind: 'report', title: `深度复盘报告（${new Date().toLocaleTimeString('zh-CN', { hour12: false })}）`, content: rep || out, raw: out });
      } else {
        created.push({ id: gid('d'), kind: 'report', title: '深度复盘完整原始输出', content: out, raw: out });
      }
      b.pendingDrafts = [...created, ...b.pendingDrafts];
      b.counters.totalCalls = (b.counters.totalCalls || 0) + 1;
      if (!targetMsgId) b.counters.draftsSinceLastThink = 0;
      await savePersisted();
      renderAll();
      toast(`深度反思完成，新增 ${created.length} 条待确认草案`);
    } catch (e) {
      liveDraft.title = '深度反思失败';
      liveDraft.content = e?.message || String(e);
      await savePersisted();
      renderAll();
      toast(e?.message || '反思失败', 4500);
    } finally {
      setBusy(false);
    }
  }

  function openExpandNodeModal(nodeId) {
    const b = curBook();
    const n = b.nodes.find((x) => x.id === nodeId);
    if (!n) return;
    openModal(`🌳 AI 扩展枝干：${n.title}（1次）`, `
      <div class="field"><label>希望往哪个方向深挖？（可选）</label><textarea id="en-ex" placeholder="例如：挖出 3 个反差细节和 2 条草蛇灰线伏笔…"></textarea></div>
    `, [
      { label: '取消', fn: closeModal },
      {
        label: '确认扩展(1次)',
        cls: 'btn-warn',
        fn: async () => {
          const extra = $('en-ex').value.trim();
          closeModal();
          setBusy(true);
          try {
            const out = await runCherryAI(
              [
                { role: 'system', content: '用这一次请求把目标节点详尽向下扩展 3-5 个高质量子枝干，严禁否定主干。末尾输出 ```json\n{"children":[{"title":"","category":"","content":"","weight":7}]}\n```' },
                { role: 'user', content: `主干：\n${b.nodes.filter((x) => x.zone === 'trunk' && x.status === 'active').map((x) => `${x.title}:${x.content}`).join('\n')}\n\n目标节点：${n.title}\n${n.content}\n${extra}` },
              ],
              { wantReasoning: true }
            );
            const p = extractJsonBlock(out);
            const created = p?.children?.length
              ? p.children.map((c) => ({ id: gid('d'), kind: 'branch', parentId: n.id, category: c.category || n.category || '子枝干', title: c.title, content: c.content, weight: Number(c.weight) || 7 }))
              : [{ id: gid('d'), kind: 'report', title: `扩展原始输出：${n.title}`, content: out, raw: out }];
            b.pendingDrafts = [...created, ...(b.pendingDrafts || [])];
            b.counters.totalCalls = (b.counters.totalCalls || 0) + 1;
            await savePersisted();
            switchDesktopTab('pending');
            if (window.innerWidth <= 860) switchMobileTab('pending');
            toast(`已生成 ${created.length} 条子枝干草案`);
          } catch (e) {
            toast(e?.message || '扩展失败', 4500);
          } finally {
            setBusy(false);
          }
        },
      },
    ]);
  }

  function openExpandWbModal() {
    openModal('📖 AI 扩写酒馆式世界书（1次）', `
      <div class="field"><label>简述你想扩写的世界观 / 势力 / 地点 / 规则</label><textarea id="ew-in" placeholder="例如：一个只收记忆不收钱的地下当铺…"></textarea></div>
    `, [
      { label: '取消', fn: closeModal },
      {
        label: '确认扩写(1次)',
        cls: 'btn-warn',
        fn: async () => {
          const idea = $('ew-in').value.trim();
          if (!idea) return toast('请填写想法');
          closeModal();
          const b = curBook();
          setBusy(true);
          try {
            const out = await runCherryAI(
              [
                { role: 'system', content: '你是酒馆式世界书设定师，请用这一次回复扩写 1-3 个详尽词条（不冲突主干）。末尾输出 ```json\n{"entries":[{"name":"","keywords":"词1, 词2","always":false,"weight":8,"content":""}]}\n```' },
                { role: 'user', content: `已有主干：\n${b.nodes.filter((x) => x.zone === 'trunk').map((x) => `${x.title}:${x.content}`).join('\n')}\n\n扩写想法：${idea}` },
              ],
              { wantReasoning: true }
            );
            const p = extractJsonBlock(out);
            const created = p?.entries?.length
              ? p.entries.map((e) => ({ id: gid('d'), kind: 'worldbook', name: e.name, keywords: e.keywords || '', always: Boolean(e.always), weight: Number(e.weight) || 8, content: e.content }))
              : [{ id: gid('d'), kind: 'worldbook', name: idea.slice(0, 18), keywords: '', always: false, weight: 8, content: out }];
            b.pendingDrafts = [...created, ...(b.pendingDrafts || [])];
            b.counters.totalCalls = (b.counters.totalCalls || 0) + 1;
            await savePersisted();
            switchDesktopTab('pending');
            if (window.innerWidth <= 860) switchMobileTab('pending');
            toast('世界书草案已生成，请审阅确认');
          } catch (e) {
            toast(e?.message || '扩写失败', 4500);
          } finally {
            setBusy(false);
          }
        },
      },
    ]);
  }

  function openAnnotateModal(msgId, quote, sentiment = 'bad') {
    openModal('框选 / 点句记批注（0费）', `
      <div class="field"><label>选中的原句</label><div class="note-box">${esc(quote)}</div></div>
      <div class="field"><label>评价</label><select id="ma-s"><option value="bad" ${sentiment === 'bad' ? 'selected' : ''}>👎 差 / 需改进</option><option value="good" ${sentiment === 'good' ? 'selected' : ''}>👍 好 / 值得保留</option></select></div>
      <div class="field"><label>原因或改法（只存本地，攒够点「🧠 深度反思」一次分析）</label><textarea id="ma-n" placeholder="例如：这里动作写得像报菜名，太死板…"></textarea></div>
    `, [
      { label: '取消', fn: closeModal },
      {
        label: '保存批注(0费)',
        cls: 'btn-primary',
        fn: async () => {
          const note = $('ma-n').value.trim();
          if (!note) return toast('请写一句原因');
          const m = curBook().messages.find((x) => x.id === msgId);
          if (m) {
            m.annotations = m.annotations || [];
            m.annotations.push({ sentiment: $('ma-s').value, quote, note });
            await savePersisted();
            renderChat();
          }
          closeModal();
          toast('批注已本地保存（0 次请求）');
        },
      },
    ]);
  }

  function openNodeModal(id, parentId, zone) {
    const b = curBook();
    const n = id ? b.nodes.find((x) => x.id === id) : { title: '', category: zone === 'trunk' ? '主干设定' : '延伸枝芽', weight: zone === 'trunk' ? 9 : 7, zone, content: '' };
    openModal(id ? '修改节点' : zone === 'trunk' ? '新建主干正史' : '新建延伸枝干', `
      <div class="field"><label>标题</label><input id="mn-t" value="${esc(n.title)}" /></div>
      <div class="row2">
        <div class="field"><label>层级</label><select id="mn-z"><option value="trunk" ${n.zone === 'trunk' ? 'selected' : ''}>主干正史</option><option value="branch" ${n.zone !== 'trunk' ? 'selected' : ''}>延伸枝干</option></select></div>
        <div class="field"><label>权重 (1-10)</label><input id="mn-w" type="number" min="1" max="10" value="${n.weight || 7}" /></div>
      </div>
      <div class="field"><label>分类</label><input id="mn-cat" value="${esc(n.category || '')}" /></div>
      <div class="field"><label>内容</label><textarea id="mn-c" style="min-height:140px">${esc(n.content || '')}</textarea></div>
    `, [
      { label: '取消', fn: closeModal },
      {
        label: '保存',
        cls: 'btn-ok',
        fn: async () => {
          const title = $('mn-t').value.trim();
          if (!title) return toast('请填标题');
          if (id) {
            n.title = title;
            n.zone = $('mn-z').value;
            n.weight = Number($('mn-w').value) || 7;
            n.category = $('mn-cat').value.trim();
            n.content = $('mn-c').value;
          } else {
            b.nodes.push({
              id: gid('node'),
              parentId,
              zone: $('mn-z').value,
              category: $('mn-cat').value.trim(),
              title,
              content: $('mn-c').value,
              weight: Number($('mn-w').value) || 7,
              locked: $('mn-z').value === 'trunk',
              status: 'active',
              createdAt: new Date().toISOString(),
            });
          }
          await savePersisted();
          closeModal();
          renderRightTab();
        },
      },
    ]);
  }

  function openWbModal(id) {
    const b = curBook();
    const w = id ? b.worldbook.find((x) => x.id === id) : { name: '', keywords: '', always: false, weight: 8, status: 'active', content: '' };
    openModal(id ? '修改世界书词条' : '新增世界书词条', `
      <div class="field"><label>名称</label><input id="mw-n" value="${esc(w.name)}" /></div>
      <div class="row2">
        <div class="field"><label>触发关键词（逗号分隔）</label><input id="mw-k" value="${esc(w.keywords || '')}" /></div>
        <div class="field"><label>权重 (1-10)</label><input id="mw-w" type="number" min="1" max="10" value="${w.weight || 8}" /></div>
      </div>
      <label class="chk-inline"><input type="checkbox" id="mw-a" ${w.always ? 'checked' : ''} /><span>常驻注入（不看关键词）</span></label>
      <div class="field"><label>词条正文</label><textarea id="mw-c" style="min-height:140px">${esc(w.content || '')}</textarea></div>
    `, [
      { label: '取消', fn: closeModal },
      {
        label: '保存',
        cls: 'btn-ok',
        fn: async () => {
          const obj = {
            id: id || gid('wb'),
            name: $('mw-n').value.trim() || '未命名词条',
            keywords: $('mw-k').value.trim(),
            weight: Number($('mw-w').value) || 8,
            always: $('mw-a').checked,
            status: id ? w.status : 'active',
            content: $('mw-c').value,
            updatedAt: new Date().toISOString(),
          };
          if (id) Object.assign(w, obj);
          else b.worldbook.unshift(obj);
          await savePersisted();
          closeModal();
          renderRightTab();
        },
      },
    ]);
  }

  function openRefModal(id) {
    const b = curBook();
    const r = id ? b.references.find((x) => x.id === id) : { type: 'article', title: '', keywords: '', always: true, weight: 9, enabled: true, content: '' };
    openModal('高权重外部参考', `
      <div class="field"><label>标题</label><input id="mr-t" value="${esc(r.title)}" placeholder="例如：其他AI的精彩分析 / 喜欢的黄金样章" /></div>
      <div class="row2">
        <div class="field"><label>类型</label><select id="mr-tp"><option value="chat" ${r.type === 'chat' ? 'selected' : ''}>其他AI优质聊天</option><option value="article" ${r.type === 'article' ? 'selected' : ''}>优秀文章/样章</option><option value="instruction" ${r.type === 'instruction' ? 'selected' : ''}>高权核心指令</option></select></div>
        <div class="field"><label>权重 (1-10)</label><input id="mr-w" type="number" min="1" max="10" value="${r.weight || 9}" /></div>
      </div>
      <div class="field"><label>触发词（取消常驻时生效）</label><input id="mr-k" value="${esc(r.keywords || '')}" /></div>
      <label class="chk-inline"><input type="checkbox" id="mr-a" ${r.always ? 'checked' : ''} /><span>常驻注入</span></label>
      <div class="field"><label>全文内容</label><textarea id="mr-c" style="min-height:150px">${esc(r.content || '')}</textarea></div>
    `, [
      { label: '取消', fn: closeModal },
      {
        label: '保存',
        cls: 'btn-ok',
        fn: async () => {
          const obj = {
            id: id || gid('ref'),
            type: $('mr-tp').value,
            title: $('mr-t').value.trim() || '外部参考',
            weight: Number($('mr-w').value) || 9,
            keywords: $('mr-k').value.trim(),
            always: $('mr-a').checked,
            enabled: id ? r.enabled : true,
            content: $('mr-c').value,
          };
          if (id) Object.assign(r, obj);
          else b.references.unshift(obj);
          await savePersisted();
          closeModal();
          renderRightTab();
        },
      },
    ]);
  }

  async function exportCurrentBook() {
    const b = curBook();
    const text = JSON.stringify(b, null, 2);
    const fname = `${b.title || 'novel'}-memory-tree.json`;
    if (hasCherry() && window.cherry.file?.save && window.cherry.file?.export) {
      try {
        await window.cherry.file.save(EXPORT_FILE, encodeBase64(text));
        const { saved } = await window.cherry.file.export(EXPORT_FILE, { suggestedName: fname });
        return toast(saved ? '已导出备份文件' : '已取消导出');
      } catch {
        // fallback to browser download
      }
    }
    const blob = new Blob([text], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = fname;
    a.click();
    toast('已触发下载 JSON 备份');
  }

  // Theme toggle (defaults to Cherry Studio clean light white)
  function applyTheme(t) {
    const mode = t === 'dark' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', mode);
    if ($('btn-theme')) $('btn-theme').textContent = mode === 'dark' ? '🌙' : '☀️';
  }
  if ($('btn-theme')) {
    $('btn-theme').onclick = async () => {
      state.settings = state.settings || {};
      state.settings.theme = state.settings.theme === 'dark' ? 'light' : 'dark';
      applyTheme(state.settings.theme);
      await savePersisted();
    };
  }

  // Event delegation
  $('btn-send').onclick = handleSendWrite;
  $('btn-stop').onclick = cancelActiveAI;
  $('btn-deep').onclick = () => openDeepModal(null);
  $('btn-preview').onclick = () => {
    const built = buildInjectedMessages(curBook(), $('prompt-input').value.trim());
    const s = built.summary;
    openModal('👁 本次硬注入上下文预览（0费）', `
      <div style="font-size:12px;color:var(--muted)">主干 <b>${s.trunk}</b> · 枝干 <b>${s.branch}</b> · 世界书 <b>${esc(s.wb.join(', ') || '无')}</b> · 参考 <b>${esc(s.refs.join(', ') || '无')}</b> · 黑名单 <b>${s.blacklist}</b> · 共 <b>${built.sysChars}</b> 字</div>
      <textarea style="min-height:320px" readonly>${esc(built.messages[0]?.content || '')}</textarea>
    `, [{ label: '关闭', fn: closeModal }]);
  };
  $('btn-new-book').onclick = () => {
    openModal('新建一本书（独立记忆树）', `
      <div class="field"><label>书名</label><input id="nb-t" placeholder="书名" /></div>
      <div class="field"><label>题材</label><input id="nb-g" placeholder="悬疑 / 仙侠 / 都市…" /></div>
    `, [
      { label: '取消', fn: closeModal },
      {
        label: '创建',
        cls: 'btn-ok',
        fn: async () => {
          const t = $('nb-t').value.trim();
          if (!t) return toast('请填书名');
          const nb = starterBook(t, $('nb-g').value.trim());
          state.books.unshift(nb);
          state.currentId = nb.id;
          await savePersisted();
          closeModal();
          renderAll();
        },
      },
    ]);
  };
  $('book-select').onchange = async (e) => {
    state.currentId = e.target.value;
    await savePersisted();
    renderAll();
  };
  $('sel-good').onclick = () => { const q = curSel.quote, id = curSel.msgId; clearSelDock(); if (id) openAnnotateModal(id, q, 'good'); };
  $('sel-bad').onclick = () => { const q = curSel.quote, id = curSel.msgId; clearSelDock(); if (id) openAnnotateModal(id, q, 'bad'); };
  $('sel-close').onclick = clearSelDock;
  $('modal-x').onclick = closeModal;
  $('mask').onclick = (e) => { if (e.target === $('mask')) closeModal(); };
  $('prompt-input').addEventListener('keydown', (e) => { if (e.ctrlKey && e.key === 'Enter') handleSendWrite(); });

  $('desktop-tabs').addEventListener('click', (e) => {
    const btn = e.target.closest('.tab');
    if (btn) switchDesktopTab(btn.dataset.tab);
  });
  $('mob-nav').addEventListener('click', (e) => {
    const btn = e.target.closest('button');
    if (btn) switchMobileTab(btn.dataset.mt);
  });

  $('chat-list').addEventListener('click', async (e) => {
    const el = e.target.closest('[data-act]');
    if (!el) return;
    const act = el.dataset.act;
    const id = el.dataset.id;
    const b = curBook();
    const m = b.messages.find((x) => x.id === id);
    if (act === 'pick-sent') return openAnnotateModal(id, el.textContent, 'bad');
    if (act === 'vote' && m) { m.vote = m.vote === el.dataset.val ? null : el.dataset.val; await savePersisted(); renderChat(); }
    else if (act === 'del-ann' && m) { m.annotations.splice(Number(el.dataset.idx), 1); await savePersisted(); renderChat(); }
    else if (act === 'sent-mode') { sentenceModeMsgId = sentenceModeMsgId === id ? null : id; renderChat(); }
    else if (act === 'del-msg') { if (confirm('删除此条消息？')) { b.messages = b.messages.filter((x) => x.id !== id); await savePersisted(); renderChat(); } }
    else if (act === 'deep-one') openDeepModal(id);
    else if (act === 'to-ref' && m) {
      b.references.unshift({ id: gid('ref'), type: 'article', title: `收藏样章 ${new Date().toLocaleTimeString('zh-CN', { hour12: false })}`, keywords: '', always: true, weight: 9, enabled: true, content: m.content });
      await savePersisted();
      toast('已存入高权重参考库');
    } else if (act === 'edit-msg' && m) {
      openModal('编辑正文 / 文末续写批评（0费）', `
        <div class="field"><label>正文</label><textarea id="em-c" style="min-height:170px">${esc(m.content)}</textarea></div>
        <div class="field"><label>文末批评/修改建议</label><textarea id="em-n">${esc(m.userNote || '')}</textarea></div>
      `, [
        { label: '取消', fn: closeModal },
        { label: '保存(0费)', cls: 'btn-primary', fn: async () => { m.content = $('em-c').value; m.userNote = $('em-n').value; await savePersisted(); renderChat(); closeModal(); } },
      ]);
    }
  });

  $('tab-body').addEventListener('click', async (e) => {
    const el = e.target.closest('[data-act]');
    if (!el) return;
    const act = el.dataset.act;
    const id = el.dataset.id;
    const b = curBook();
    if (act === 'new-trunk') openNodeModal(null, null, 'trunk');
    else if (act === 'new-branch') openNodeModal(null, 'root_style', 'branch');
    else if (act === 'edit-node') openNodeModal(id, null, 'branch');
    else if (act === 'add-child') openNodeModal(null, id, 'branch');
    else if (act === 'expand-node') openExpandNodeModal(id);
    else if (act === 'lock-node') { const n = b.nodes.find((x) => x.id === id); if (n) { n.locked = !n.locked; await savePersisted(); renderRightTab(); } }
    else if (act === 'prune-node') {
      const n = b.nodes.find((x) => x.id === id);
      if (!n) return;
      const reason = prompt(`剪枝「${n.title}」并拉黑，原因：`, '不合口味');
      if (reason === null) return;
      n.status = 'pruned';
      b.prunedBlacklist.unshift({ id: gid('pr'), title: n.title, reason: reason.trim(), createdAt: new Date().toISOString() });
      await savePersisted();
      renderRightTab();
    } else if (act === 'del-bl') { b.prunedBlacklist.splice(Number(el.dataset.idx), 1); await savePersisted(); renderRightTab(); }
    else if (act === 'approve') {
      const idx = (b.pendingDrafts || []).findIndex((x) => x.id === id);
      if (idx === -1) return;
      const d = b.pendingDrafts[idx];
      makeSnapshot(b, `确认草案：${d.title || d.name || ''}`);
      const z = el.dataset.zone;
      if (z === 'wb') b.worldbook.unshift({ id: gid('wb'), name: d.name, keywords: d.keywords || '', always: Boolean(d.always), weight: d.weight || 8, status: 'active', content: d.content });
      else if (z === 'ref') b.references.unshift({ id: gid('ref'), type: 'instruction', title: d.title, keywords: '', always: false, weight: 8, enabled: true, content: d.content });
      else b.nodes.push({ id: gid('node'), parentId: d.parentId || 'root_style', zone: z === 'trunk' ? 'trunk' : 'branch', category: d.category || '延伸枝芽', title: d.title, content: d.content, weight: d.weight || 7, locked: z === 'trunk', status: 'active', createdAt: new Date().toISOString() });
      b.pendingDrafts.splice(idx, 1);
      await savePersisted();
      renderAll();
      toast('已备份快照并写入！');
    } else if (act === 'reject') {
      const idx = (b.pendingDrafts || []).findIndex((x) => x.id === id);
      if (idx === -1) return;
      const d = b.pendingDrafts[idx];
      if (el.dataset.bl === '1') {
        const r = prompt('剪枝拉黑原因（防 AI 再次推荐）：', '不合适');
        if (r === null) return;
        b.prunedBlacklist.unshift({ id: gid('pr'), title: d.title || d.name || '草案', reason: r.trim(), createdAt: new Date().toISOString() });
      }
      b.pendingDrafts.splice(idx, 1);
      await savePersisted();
      renderAll();
    } else if (act === 'view-raw') {
      const d = (b.pendingDrafts || []).find((x) => x.id === id);
      if (d) openModal('原始完整输出', `<textarea style="min-height:340px" readonly>${esc(d.raw || d.content)}</textarea>`, [{ label: '关闭', fn: closeModal }]);
    } else if (act === 'new-wb') openWbModal(null);
    else if (act === 'edit-wb') openWbModal(id);
    else if (act === 'expand-wb') openExpandWbModal();
    else if (act === 'toggle-wb') { const w = b.worldbook.find((x) => x.id === id); if (w) { w.status = w.status === 'active' ? 'disabled' : 'active'; await savePersisted(); renderRightTab(); } }
    else if (act === 'del-wb') { if (confirm('删除词条？')) { b.worldbook = b.worldbook.filter((x) => x.id !== id); await savePersisted(); renderRightTab(); } }
    else if (act === 'new-ref') openRefModal(null);
    else if (act === 'edit-ref') openRefModal(id);
    else if (act === 'toggle-ref') { const r = b.references.find((x) => x.id === id); if (r) { r.enabled = !r.enabled; await savePersisted(); renderRightTab(); } }
    else if (act === 'del-ref') { if (confirm('删除参考？')) { b.references = b.references.filter((x) => x.id !== id); await savePersisted(); renderRightTab(); } }
    else if (act === 'lock-sl') { const s = b.sliders[Number(el.dataset.idx)]; if (s) { s.locked = !s.locked; await savePersisted(); renderRightTab(); } }
    else if (act === 'save-snap') { const r = prompt('快照备注：', '手动快照'); if (r !== null) { makeSnapshot(b, r); await savePersisted(); renderRightTab(); toast('快照已保存'); } }
    else if (act === 'restore-snap') {
      const s = (state.snapshots[b.id] || []).find((x) => x.snapId === id);
      if (s && confirm('确定回滚到此快照？')) { makeSnapshot(b, '回滚前自动备份'); Object.assign(b, JSON.parse(JSON.stringify(s.data))); await savePersisted(); renderAll(); toast('已成功回滚'); }
    } else if (act === 'export-json') exportCurrentBook();
    else if (act === 'import-json') $('file-import').click();
  });

  $('tab-body').addEventListener('input', (e) => {
    if (e.target.dataset.sl !== undefined) {
      const el = $(`sv-${e.target.dataset.sl}`);
      if (el) el.textContent = e.target.value;
    }
  });
  $('tab-body').addEventListener('change', async (e) => {
    if (e.target.dataset.sl !== undefined) {
      curBook().sliders[Number(e.target.dataset.sl)].value = Number(e.target.value);
      await savePersisted();
    }
  });

  $('file-import').onchange = async (ev) => {
    const f = ev.target.files?.[0];
    if (!f) return;
    try {
      const imp = JSON.parse(await f.text());
      if (!Array.isArray(imp.nodes)) throw new Error('不是有效的记忆树 JSON');
      imp.id = imp.id || gid('book');
      const idx = state.books.findIndex((x) => x.id === imp.id);
      if (idx >= 0) {
        if (!confirm(`覆盖已有《${state.books[idx].title}》？`)) return;
        makeSnapshot(state.books[idx], '导入覆盖前备份');
        state.books[idx] = imp;
      } else state.books.unshift(imp);
      state.currentId = imp.id;
      await savePersisted();
      renderAll();
      toast('导入成功！');
    } catch (e) {
      toast('导入失败：' + e.message, 4500);
    } finally {
      ev.target.value = '';
    }
  };

  async function init() {
    const saved = await loadPersisted();
    if (saved?.books?.length) state = saved;
    else {
      const sb = starterBook();
      state.books = [sb];
      state.currentId = sb.id;
      await savePersisted();
    }
    $('chk-write-reasoning').checked = Boolean(state.settings?.writeReasoning);
    applyTheme(state.settings?.theme || 'light');

    if (hasCherry() && window.cherry.ai?.getCapabilities) {
      hostCapabilities.inCherry = true;
      try {
        const caps = await window.cherry.ai.getCapabilities({ model: 'default' });
        hostCapabilities.available = Boolean(caps?.available);
        hostCapabilities.reasoning = Boolean(caps?.reasoning);
        $('host-status').textContent = hostCapabilities.available ? '✅ 已连接 Cherry Studio 默认模型' : '⚠ 请先在 Cherry Studio 配置默认模型';
      } catch {
        $('host-status').textContent = '⚠ 无法读取模型状态';
      }
    } else {
      $('host-status').textContent = '预览模式（装入 Cherry Studio 小程序即可直连模型）';
    }
    renderAll();
  }

  init();
})();
