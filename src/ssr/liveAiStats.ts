/**
 * Live AI stats section (homepage `.st8`).
 * Markup matches design/v6 handoff homepage-single-file.html (dual-line chart + empty stats sponsor).
 */

const I_PASS = `<svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" style="flex:none"><path d="M8 1.5 13.5 3.6V7.6c0 3.3-2.3 5.7-5.5 6.9C4.8 13.3 2.5 10.9 2.5 7.6V3.6Z"></path><path d="M5.5 7.9 7.3 9.7 10.7 6.2"></path></svg>`;
const I_CAUTION = `<svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" style="flex:none"><path d="M8 2 14.5 13.5H1.5Z"></path><path d="M8 6.5V9.5M8 11.5V11.6"></path></svg>`;
const I_BLOCK = `<svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" style="flex:none"><path d="M5.3 1.8H10.7L14.2 5.3V10.7L10.7 14.2H5.3L1.8 10.7V5.3Z"></path><path d="M5.8 5.8 10.2 10.2M10.2 5.8 5.8 10.2"></path></svg>`;
const I_UNKNOWN = `<svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" style="flex:none"><circle cx="8" cy="8" r="6" stroke-dasharray="2.6 2.2"></circle><path d="M5.5 8H10.5"></path></svg>`;
const I_SPONSORED = `<svg aria-hidden="true" width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M2.5 6.5v3h2.2L11 12.7V3.3L4.7 6.5zM5 9.7l.8 3.3M13.5 6.7v2.6"></path></svg>`;

export type LiveAiStatsSponsor = {
  /** Filled sponsor line; when omitted, empty "Your tool here" state is used. */
  html?: string;
};

/**
 * Homepage Live AI stats band. Loads `/api/trust/visits` via aiskimo-ui.js.
 * Until valid data arrives the client keeps sample numbers + the Sample data label.
 */
export function renderLiveAiStatsSection(opts?: {
  liveUrl?: string;
  /** Optional filled AI-stats sponsor line HTML (`.ln8`). Preview-only when set. */
  statsSponsorHtml?: string;
}): string {
  const live = opts?.liveUrl ?? '/api/trust/visits';
  const ln8 =
    opts?.statsSponsorHtml?.trim() ||
    `<p class="ln8"><span>AI stats presented by</span><a href="/advertise">Your tool here</a><span>US$10 a week</span></p>`;
  return `<section class="st8" aria-labelledby="st-t" data-live="${live}"><div class="wrap">
<div class="sth"><div><h2 id="st-t"><i class="lv" aria-hidden="true"></i>AI agents reading AIskimo</h2></div><div class="str"><span class="smp" data-sample>Sample data</span><div class="rg2" role="group" aria-label="Time range"><button type="button" data-r="7" aria-pressed="false">7 days</button><button type="button" data-r="30" aria-pressed="true">30 days</button></div></div></div>
<div class="bn">
<div class="w8 wa"><div class="wat"><div><h3>AI visits so far</h3><p class="bigp"><span class="vh" data-total>1,234,567</span><span class="od" data-od aria-hidden="true"></span></p></div><p class="sn2" data-since hidden></p></div>
<div class="wac"><div class="dcap"><ul class="lg8"><li><svg viewBox="0 0 26 10" aria-hidden="true"><path d="M2 5h22" stroke="#fff" stroke-width="3.5" stroke-linecap="round"/></svg>AI visits per day<b data-aa></b></li><li data-hl><svg viewBox="0 0 26 10" aria-hidden="true"><path d="M2 5h22" stroke="#8FF3E4" stroke-width="3.5" stroke-linecap="round" stroke-dasharray="1.5 4"/></svg>Human visits per day<b data-ha></b></li></ul><span data-delta></span></div><div class="ch big" data-chart tabindex="0" role="img" aria-label="Line chart of AI visits and human visits per day"></div></div>
${ln8}</div>
<div class="w8 wb8"><div class="wh8"><h3>Most active AI</h3><span data-rl>Last 30 days</span></div><ol class="bt" data-bots><li><span><b>GPTBot</b> OpenAI</span><em>162,149</em><i style="width:100.0%"></i></li><li><span><b>ClaudeBot</b> Anthropic</span><em>99,784</em><i style="width:61.5%"></i></li><li><span><b>ChatGPT-User</b> OpenAI</span><em>87,960</em><i style="width:54.2%"></i></li><li><span><b>OAI-SearchBot</b> OpenAI</span><em>58,207</em><i style="width:35.9%"></i></li><li><span><b>Claude-User</b> Anthropic</span><em>45,671</em><i style="width:28.2%"></i></li><li><span><b>PerplexityBot</b> Perplexity</span><em>24,946</em><i style="width:15.4%"></i></li></ol></div>
<div class="w8 ws8" style="--c:#2F6BE8" data-src="crawlers"><h3><i aria-hidden="true"></i>AI crawlers</h3><p class="v8"><b data-v>415,767</b><span data-d></span></p><p class="d8">GPTBot, ClaudeBot</p><div class="ch sp" data-spark role="img" aria-label="Line chart of AI crawlers per day"></div></div><div class="w8 ws8" style="--c:#087F8C" data-src="mcp"><h3><i aria-hidden="true"></i>MCP calls</h3><p class="v8"><b data-v>115,804</b><span data-d></span></p><p class="d8">Agents using our tools</p><div class="ch sp" data-spark role="img" aria-label="Line chart of MCP calls per day"></div></div><div class="w8 ws8" style="--c:#6A4FEA" data-src="assistants"><h3><i aria-hidden="true"></i>AI assistants</h3><p class="v8"><b data-v>169,153</b><span data-d></span></p><p class="d8">ChatGPT, Claude</p><div class="ch sp" data-spark role="img" aria-label="Line chart of AI assistants per day"></div></div><div class="w8 ws8" style="--c:#0E9F82" data-src="api"><h3><i aria-hidden="true"></i>API and llms.txt</h3><p class="v8"><b data-v>75,953</b><span data-d></span></p><p class="d8">Scripts and readers</p><div class="ch sp" data-spark role="img" aria-label="Line chart of API and llms.txt per day"></div></div>
<div class="w8 wt"><div class="wh8"><h3>Today, hour by hour</h3><span>Sydney time</span></div><p class="v8"><b data-today>22,284</b><span class="d8">visits so far</span></p><div class="ch hr" data-hours role="img" aria-label="Column chart of AI visits per hour today"></div></div>
<div class="w8 wv8"><div class="wh8"><h3>Checked before installing</h3><span data-rl>Last 30 days</span></div><p class="v8"><b data-ck>60,218</b><span class="d8">tools looked up by agents</span></p><div class="vb" aria-hidden="true"><i class="pass" data-vb="pass" style="flex-grow:34857"></i><i class="caution" data-vb="caution" style="flex-grow:13665"></i><i class="block" data-vb="block" style="flex-grow:4285"></i><i class="unknown" data-vb="unknown" style="flex-grow:7411"></i></div><dl class="vl"><div class="pass"><dt><i aria-hidden="true">${I_PASS}</i>Passed</dt><dd data-vd="pass">34,857</dd></div><div class="caution"><dt><i aria-hidden="true">${I_CAUTION}</i>Caution</dt><dd data-vd="caution">13,665</dd></div><div class="block"><dt><i aria-hidden="true">${I_BLOCK}</i>Blocked</dt><dd data-vd="block">4,285</dd></div><div class="unknown"><dt><i aria-hidden="true">${I_UNKNOWN}</i>Not listed yet</dt><dd data-vd="unknown">7,411</dd></div></dl></div>
<div class="w8 wm8"><div class="wh8"><h3 data-mt>Road to 2 million</h3></div><p class="v8"><b data-mp>61.7%</b><span class="d8">of the way</span></p><div class="ml"><i data-mb style="width:61.7%"></i></div><p class="mk" data-mk></p><p class="d8" data-me></p></div>
</div>
<details class="tb8"><summary>View the daily numbers as a table</summary><div><table><thead><tr><th scope="col">Day</th><th scope="col">AI crawlers</th><th scope="col">MCP calls</th><th scope="col">AI assistants</th><th scope="col">API and llms.txt</th><th scope="col">AI total</th><th scope="col">Human visits</th></tr></thead><tbody data-tb></tbody></table></div></details>
</div><div class="tip" data-tip aria-hidden="true" hidden></div></section>`;
}

/** Chip markup shared by paid spots (also used when filling preview sponsors). */
export function sponsoredChipHtml(): string {
  return `<span class="spc">${I_SPONSORED}Sponsored</span>`;
}
