#!/usr/bin/env node
import { version } from './version.js';
import { createInterface } from 'node:readline/promises';
import { consentPrompt } from './checkout/consent.js';
import { agentPlan } from './agent.js';
import { parseArgs } from 'node:util';
import { basename, extname, dirname, join } from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { z } from 'zod';
import {
  draftInquiry,
  requestFont,
  fontOptions,
  findFonts,
  demoRequest,
  existingLicense,
} from './engine.js';
import { ensure, formatMoney, friendly, purchaseSchema, details, type Plan } from './types.js';
import { mcpConfig } from './config.js';
import { existsSync } from 'node:fs';
import { listKits, profile, profiles, pretty, readAttachment, type Files, exportKit } from './vault.js';
import { inbox, collectOrder } from './checkout/collect.js';
import {
  confirmUnpaid,
  readReview,
  recentReviews,
  claimReview,
  reportOrder,
  askAgentReview,
} from './checkout/ledger.js';
import { followFoundry, unfollowFoundry } from './catalog/follow.js';
import { connectFoundry, decide, reconcile, view } from './checkout/seller.js';
import { verifiedTerms, orderSchema } from './checkout/terms.js';
import { inspectFoundry, manifestSchema, discoveryPath } from './discovery.js';
import { addFont, addKit, auditProject, installProject } from './project/index.js';
import { localProfile, linkProfile, unlinkProfile } from './project/profile.js';
import { planFonts } from './plan.js';
import { inventoryPaths } from './inventory.js';
import { inventoryText } from './inventory-text.js';
import { inspectFile } from './identify.js';
import { importProof, importDetails } from './import.js';

const help = `Buyfont · web font licensing

  buyfont add "Inter" --styles 400,700  Install website files and write fonts.lock
  buyfont add --kit ID --profile NAME  Use a delivered kit after checking its rights
  buyfont project [PROFILE]         Remember a profile for this site or show the link
  buyfont project --unlink          Forget this association, preserving the profile
  buyfont install [--offline]       Restore exact fonts from fonts.lock without a purchase
  buyfont audit --profile NAME      Check files, usage caps and renewal dates locally
  buyfont "Inter" --styles 400,700 --out ./inter
  buyfont search "Neue Helvetica"
  buyfont plan "Inter" "Söhne Buch"  Research multiple families without preparing a cart
  buyfont inquiry "Suisse Int’l"    Draft a seller quote request without sending it
  buyfont "ABC Diatype" --styles Regular --profile studio --prepare
  buyfont profile studio --licensee "Studio LLC" --domain example.org --employees 8 --standard --role self
  buyfont install-browser           Install Chromium for supported seller carts
  buyfont mcp                       MCP server over stdio
  buyfont mcp --catalog-only        Public research with no checkout tools
  buyfont mcp --project PATH        Scope project tools to an existing site directory
  buyfont plan "Inter" --offline   Use the bundled index without network access
  buyfont follow ORIGIN [--refresh]  Save a public catalog without connecting payment
  buyfont unfollow ORIGIN           Remove just this local catalog
  buyfont manifest [FILE]           Print an example or check a local seller manifest
  buyfont seller ORIGIN             Inspect a seller’s public manifest without connecting
  buyfont connect ORIGIN --token-env BUYFONT_TOKEN_NAME    Connect a trusted seller
  buyfont config                    MCP configuration JSON
  buyfont demo                      Simulate an order locally
  buyfont check FAMILY --profile NAME   Find existing licenses for this project
  buyfont orders                    Recent checkout reviews and orders
  buyfont profiles                  List saved project names
  buyfont collect ID [--bundle DELIVERY.zip] [--faces FACES.json]  File original documents
  buyfont list                      Show downloaded and imported kits
  buyfont styles "Söhne"            List current style names
  buyfont inspect FILE...           Read family names from CSS or a local font
  buyfont inventory DIR...          Check CSS and font files against saved kits
  buyfont export ID --out PATH      Copy a private kit to a new directory
  buyfont export ID --web-only --out PATH   Open kits only, WOFF2 + CSS + license
  buyfont review FILE.json          Record a pending review for an exact checkout
  buyfont review ID                 Buyer only, decide in an interactive terminal
  buyfont status ID                 Check approval or reconcile an order
  buyfont claim ID CURRENT.json     Consume approval for matching terms once
  buyfont record ID ORDER.json      Record a confirmed external order
  buyfont import INFO.json --bundle DELIVERY.zip [--receipt FILE] [--license FILE]
  buyfont import INFO.json --receipt FILE --license FILE [--file FONT.woff2]

Pass a name, result ID or public product URL. Use "buyfont buy NAME" for reserved command names.
Options include --licensee, --domain, --styles, --subsets, --pageviews, --visitors, --employees,
--role self|client, --standard or --enterprise, --seller URL, --profile, --use,
--license-class personal|commercial, --term (when a shop offers duration choices), --views (JTD), --computers (JTD or DJR),
--swiss-plan personal|company|group, --company-employees N, --sharing or --no-sharing,
--prepare, --json and --help. Preparing a seller cart may share client details.
Use --new-license only after checking the existing license and confirming a new one is needed.
A paid transaction always requires buyer review. External shops can require a handoff.`;

const str = { type: 'string' } as const,
  flag = { type: 'boolean' } as const;
const readJSON = async (file?: string) => {
  ensure(file, 'Supply a local JSON file.');
  try {
    return JSON.parse(await readFile(file, 'utf8')) as unknown;
  } catch {
    ensure(false, 'Unreadable JSON file. Supply a path to valid JSON.');
  }
};
const split = (s?: string) => s?.split(',').map((x) => x.trim());
const n = (v?: string) => (v === undefined ? undefined : Number(v));
function showPlan(p: Plan) {
  const lines = [
    p.font ? `${p.font.family} · ${p.font.seller}` : 'Buyfont',
    p.message,
    ...(p.questions?.map((q) => q.prompt + (q.choices?.length ? ' — ' + q.choices.join(', ') : '')) ??
      []),
    ...(p.candidates?.map((f) => `  ${f.id}   ${f.family} · ${f.seller}`) ?? []),
    p.offer
      ? `${p.offer.subtotal ? formatMoney(p.offer.subtotal) : p.offer.displaySubtotal} before final tax · ${p.offer.coverage}`
      : null,
    ...(p.offer?.lines ?? []),
    p.selection?.tier ? p.selection.tier + ' · ' + p.selection.coverage : null,
    ...(p.selection?.lines ?? []),
    p.selection?.displaySubtotal
      ? 'Displayed subtotal · ' +
        p.selection.displaySubtotal +
        '. Confirm currency and tax at checkout.'
      : null,
    ...(p.notes ?? []),
    p.font?.termsUrl ? 'Seller terms or guidance  ' + p.font.termsUrl : null,
    p.actionUrl,
    p.kit?.location,
    p.fallback?.url,
    p.reviewId ? 'Buyer only · run buyfont review ' + p.reviewId : null,
  ];
  console.log(lines.filter(Boolean).join('\n'));
}
function openLocal(url: string) {
  ensure(
    /^http:\/\/127\.0\.0\.1:\d+(?:\/#review\/[a-f0-9-]{36})?$/.test(url),
    'Only local Buyfont pages can open automatically.',
  );
  const command =
    process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'rundll32.exe' : 'xdg-open';
  const args = process.platform === 'win32' ? ['url.dll,FileProtocolHandler', url] : [url];
  const child = spawn(command, args, { stdio: 'ignore', detached: true });
  child.on('error', () => console.error('Open the printed Buyfont URL in this computer’s browser.'));
  child.unref();
}
async function run() {
  const { values: v, positionals: pos } = parseArgs({
    allowPositionals: true,
    options: {
      help: { type: 'boolean', short: 'h' },
      json: flag,
      version: flag,
      open: flag,
      'web-only': flag,
      'catalog-only': flag,
      offline: flag,
      refresh: flag,
      unlink: flag,
      project: str,
      kit: str,
      'token-env': str,
      styles: str,
      subsets: str,
      licensee: str,
      domain: str,
      role: str,
      use: str,
      profile: str,
      term: str,
      'swiss-plan': str,
      'license-class': str,
      'company-employees': str,
      sharing: flag,
      'no-sharing': flag,
      views: str,
      computers: str,
      pageviews: str,
      visitors: str,
      employees: str,
      enterprise: flag,
      standard: flag,
      prepare: flag,
      'new-license': flag,
      out: str,
      port: str,
      seller: str,
      bundle: str,
      faces: str,
      receipt: str,
      license: str,
      file: { type: 'string', multiple: true },
    },
  });
  if (v.help || (!pos.length && !v.version)) {
    console.log(help);
    return;
  }
  if (v.version) {
    console.log(version);
    return;
  }
  const [cmd, arg, third] = pos;
  ensure(
    cmd === 'serve' || (!v.open && !v.port),
    'Use a buyer terminal for review. Run buyfont review ID.',
  );
  ensure(!v.kit || cmd === 'add', 'Use --kit with add.');
  ensure(
    !v.project ||
      [
        'add',
        'install',
        'audit',
        'mcp',
        'project',
        'plan',
        'check',
        'inventory',
        'buy',
        'inquiry',
      ].includes(cmd!),
    'Use --project with project, plan, check, inventory, add, install, audit, buy, inquiry or mcp.',
  );
  ensure(!v.unlink || cmd === 'project', 'Use --unlink with project.');
  ensure(!v['catalog-only'] || cmd === 'mcp', 'Use --catalog-only with mcp.');
  ensure(
    !v.offline || ['search', 'plan', 'mcp', 'install', 'add', 'audit'].includes(cmd!),
    '--offline requires search, plan, add, install, audit or mcp.',
  );
  const webOnly = v['web-only'];
  ensure(!webOnly || v.out, 'Use --web-only with --out and a new directory.');
  if (cmd === 'install-browser') {
    const dir = dirname(fileURLToPath(import.meta.resolve('playwright-core/package.json')));
    const install = spawn(process.execPath, [join(dir, 'cli.js'), 'install', 'chromium'], {
      stdio: 'inherit',
    });
    const [code] = await once(install, 'close');
    ensure(
      code === 0,
      'Chromium could not be installed. Use the seller link or run buyfont install-browser again.',
    );
    return;
  }
  const json = (d: unknown) => process.stdout.write(pretty(d));
  if (cmd === 'mcp') {
    const { startMcp } = await import('./mcp.js');
    return startMcp(v['catalog-only'] || v.offline, v.offline, v.project);
  }
  if (cmd === 'config') {
    json(mcpConfig());
    return;
  }
  if (cmd === 'serve') {
    // Compatibility for local source checkouts only. Agent releases exclude this module.
    ensure(
      existsSync(new URL('./http.js', import.meta.url)),
      'This is the agent package. Run buyfont mcp or use the CLI.',
    );
    const { serve } = await import('./http.js');
    const server = await serve({
      port: z
        .number()
        .int()
        .min(0)
        .max(65535)
        .parse(n(v.port) ?? 0),
    });
    if (v.open) openLocal(server.origin);
    if (v.json) json({ url: server.origin });
    else console.log('Buyfont is running at ' + server.origin + '\nPress Ctrl+C to stop.');
    return;
  }
  ensure(!v.refresh || cmd === 'follow', 'Use --refresh with follow only.');
  if (cmd === 'follow' || cmd === 'unfollow') {
    ensure(
      arg && !v['token-env'] && !v.prepare,
      'Provide only the HTTPS origin of the public catalog.',
    );
    json(cmd === 'follow' ? await followFoundry(arg, v.refresh) : await unfollowFoundry(arg));
    return;
  }
  if (cmd === 'connect') {
    ensure(
      arg && v['token-env'],
      'Supply the trusted seller origin and --token-env variable name, never its value.',
    );
    json(await connectFoundry(arg, v['token-env']));
    return;
  }
  if (cmd === 'manifest') {
    ensure(!third, 'Supply one local manifest file or omit it for an example.');
    const path = arg ?? fileURLToPath(new URL('../examples/buyfont.json', import.meta.url));
    const raw = await readJSON(path);
    const listing = manifestSchema.parse(raw);
    if (!arg) return json(listing);
    const data = await readFile(path);
    ensure(data.length <= 2_000_000, 'Publish a manifest of 2 MB or less.');
    json({
      valid: true,
      id: listing.id,
      products: listing.products.length,
      checkout: listing.checkout,
      publishAt: listing.origin + discoveryPath,
      bytes: data.length,
    });
    return;
  }
  if (cmd === 'seller') {
    ensure(arg, 'Provide the seller HTTPS origin.');
    json(await inspectFoundry(arg));
    return;
  }
  // Never combine an implicit owner with a different explicitly named client.
  async function savedProfile() {
    if (v.profile || v.licensee || v.domain) return v.profile;
    return localProfile(v.project ?? process.cwd());
  }
  if (cmd === 'plan') {
    ensure(!v.prepare && !v.out, 'Planning cannot create a cart or download fonts.');
    json(
      await planFonts({
        fonts: pos.slice(1),
        usage: Object.fromEntries(
          Object.entries({
            monthlyPageviews: n(v.pageviews),
            monthlyVisitors: n(v.visitors),
            monthlyViews: n(v.views),
            employees: n(v.employees),
            companyEmployees: n(v['company-employees']),
            desktopComputers: n(v.computers),
          }).filter(([, amount]) => amount !== undefined),
        ),
        offline: v.offline,
        profile: await savedProfile(),
        licenseClass: purchaseSchema.shape.licenseClass.parse(v['license-class']),
        swissPlan: purchaseSchema.shape.swissPlan.parse(v['swiss-plan']),
      }),
    );
    return;
  }
  if (cmd === 'search') {
    const r = await findFonts(pos.slice(1).join(' '), v.offline);
    if (v.json) json(r);
    else
      console.log(
        [
          ...r.results.map((f) => `${f.id}  ${f.family} · ${f.seller}`),
          ...r.warnings,
          ...(!r.results.length ? ['No exact listing. ' + r.fallback?.url] : []),
        ].join('\n'),
      );
    return;
  }
  if (cmd === 'styles') {
    const plan = await fontOptions(pos.slice(1).join(' '));
    if (v.json) json(plan);
    else if (plan.options?.styles.length)
      console.log(
        [
          plan.font?.family,
          ...plan.options.styles.map((s) => '  ' + s),
          plan.options.subsets ? 'Subsets · ' + plan.options.subsets.join(', ') : null,
        ]
          .filter(Boolean)
          .join('\n'),
      );
    else showPlan(plan);
    return;
  }
  if (cmd === 'inspect') {
    ensure(arg, 'Supply a local CSS or font file.');
    const found = [];
    for (const path of pos.slice(1)) {
      const status = { limitReached: false };
      const families = await inspectFile(path, await readAttachment(path), status);
      found.push({ file: basename(path), families, ...status });
    }
    if (v.json) json(found);
    else {
      for (const group of found) {
        console.log(group.file);
        for (const ref of group.families) {
          console.log('  ' + ref.family + (ref.styles.length ? ' · ' + ref.styles.join(', ') : ''));
          if (ref.warning) console.log('  ' + ref.warning);
        }
        if (!group.families.length) console.log('  No named families found.');
        if (group.limitReached)
          console.log('  Scan limit reached. Check smaller sections of this stylesheet.');
      }
      console.log('These are names from the file. Check the seller and usage rights separately.');
    }
    return;
  }
  if (cmd === 'check') {
    const query = {
      family: pos.slice(1).join(' '),
      profile: await savedProfile(),
      ...(v.domain ? { domain: v.domain } : {}),
      ...(v.licensee ? { licensee: v.licensee } : {}),
    };
    json(await existingLicense(query));
    return;
  }
  if (cmd === 'profiles') {
    json((await profiles()).map((p) => p.name));
    return;
  }
  if (cmd === 'orders') {
    json(await recentReviews());
    return;
  }

  if (cmd === 'list') {
    json(await listKits());
    return;
  }
  if (cmd === 'export') {
    ensure(arg && v.out, 'Provide a kit ID and --out directory.');
    json({ location: await exportKit(arg, v.out, { webOnly }) });
    return;
  }
  if (cmd === 'collect' && !v.bundle && !v.receipt && !v.license && !v.file) {
    ensure(arg, 'Pass the checkout review ID.');
    json(await view(await collectOrder(arg, undefined, v.faces ? await readJSON(v.faces) : undefined)));
    return;
  }
  if (cmd === 'import' || cmd === 'collect') {
    ensure(
      v.bundle || (v.receipt && v.license),
      'Pass --bundle or both --receipt and --license with your documents.',
    );
    const files: Files = {};
    if (v.bundle) {
      ensure(/\.zip$/i.test(v.bundle), 'Use a .zip file with --bundle.');
      files['delivery.zip'] = await readAttachment(v.bundle);
    }
    for (const [key, file] of Object.entries({ receipt: v.receipt, license: v.license })) {
      if (!file) continue;
      ensure(/\.(?:pdf|txt)$/i.test(file), 'Use a PDF or text file for each document.');
      files[key + extname(file).toLowerCase()] = await readAttachment(file);
    }
    for (const file of v.file ?? []) {
      const name = basename(file);
      ensure(!files[name] && /\.woff2$/i.test(name), 'Each webfont needs a unique .woff2 filename.');
      files[name] = await readAttachment(file);
    }
    if (cmd === 'collect') {
      ensure(arg, 'Pass the checkout review ID.');
      json(await view(await collectOrder(arg, files, v.faces ? await readJSON(v.faces) : undefined)));
    } else json(await importProof(importDetails.parse(await readJSON(arg)), files));
    return;
  }
  if (cmd === 'status' || cmd === 'claim' || cmd === 'record') {
    ensure(arg, 'Pass the checkout review ID.');
    if (cmd === 'status') json(await view(await reconcile(arg)));
    if (cmd === 'claim') json(await claimReview(arg, verifiedTerms(await readJSON(third))));
    if (cmd === 'record') {
      const review = await reportOrder(arg, orderSchema.parse(await readJSON(third)));
      json({ ...(await view(review)), inbox: await inbox(review) });
    }
    return;
  }
  if (cmd === 'review') {
    const byId = arg && /^[a-f0-9-]{36}$/.test(arg);
    const r = byId ? await readReview(arg!) : await askAgentReview(await readJSON(arg));
    const review = await view(r);
    if (byId && !v.json) {
      const withdraw = review.phase === 'approved' && review.channel === 'agent';
      const reconcileUnpaid =
        ['claimed', 'unknown'].includes(review.phase) && Date.now() > Date.parse(review.deadline);
      if (review.phase === 'pending' || withdraw || reconcileUnpaid) {
        ensure(
          process.stdin.isTTY && process.stdout.isTTY,
          'Only the buyer may review in an interactive terminal. Use status ID to check progress.',
        );
        const terminal = createInterface({ input: process.stdin, output: process.stdout });
        try {
          if (withdraw || reconcileUnpaid) {
            const { scope, total } = review.quote.terms;
            console.log(
              scope.family + ' · ' + scope.licensee + ' · ' + scope.domain + ' · ' + formatMoney(total),
            );
            if (withdraw) {
              const answer = await terminal.question(
                'Type withdraw to revoke this unused approval. Enter leaves it unchanged.\n> ',
              );
              if (answer === 'withdraw') await decide(review.id, false);
            } else {
              const answer = await terminal.question(
                'Only if the seller confirmed no order or pending charge, type NO CHARGE. Enter leaves this attempt blocked.\n> ',
              );
              if (answer === 'NO CHARGE') await confirmUnpaid(review.id, answer);
            }
          } else {
            const { params } = consentPrompt(review);
            const choices = params.requestedSchema.properties.decision.enum;
            console.log(params.message);
            choices.slice(1).forEach((choice, i) => console.log('  ' + (i + 1) + ' · ' + choice));
            const answer = await terminal.question(
              'Type approve followed by the option number, or decline. Enter leaves the order pending.\n> ',
            );
            const choice = choices.findIndex((_, i) => i > 0 && answer === 'approve ' + i);
            if (choice > 0 || answer === 'decline')
              await decide(
                review.id,
                choice > 0,
                undefined,
                choice > 0 ? review.paymentChoices?.[choice - 1] : undefined,
              );
          }
        } finally {
          terminal.close();
        }
        json({ review: await view(await readReview(review.id)) });
        return;
      }
    }
    json({ review });
    return;
  }
  ensure(!(v.sharing && v['no-sharing']), 'Choose either --sharing or --no-sharing.');
  ensure(!(v.enterprise && v.standard), 'Choose either --standard or --enterprise.');
  const props = Object.fromEntries(
    Object.entries({
      domain: v.domain,
      licensee: v.licensee,
      monthlyPageviews: n(v.pageviews),
      monthlyVisitors: n(v.visitors),
      employees: n(v.employees),
      monthlyViews: n(v.views),
      desktopComputers: n(v.computers),
      companyEmployees: n(v['company-employees']),
      role: v.role,
      enterprise: v.enterprise ? true : v.standard ? false : undefined,
    }).filter(([, value]) => value !== undefined),
  );
  if (cmd === 'project') {
    const root = v.project ?? process.cwd();
    ensure(!(arg && v.unlink) && pos.length <= 2, 'Choose one profile, or use --unlink.');
    if (v.unlink) json(await unlinkProfile(root));
    else if (arg) json(await linkProfile(root, arg));
    else {
      const name = await localProfile(root);
      json({ profile: name ?? null, linked: !!name });
    }
    return;
  }
  if (cmd === 'profile') {
    ensure(arg, 'Supply a profile name.');
    json(await profile(arg, Object.keys(props).length ? details.parse(props) : undefined));
    return;
  }
  if (cmd === 'inventory') {
    ensure(!v.prepare && !v.open && !v.out, 'Inventory is read-only. Supply file or folder paths.');
    const name = await savedProfile();
    const facts = details.parse({ ...(name ? await profile(name) : {}), ...props });
    const report = await inventoryPaths(pos.slice(1), facts);
    if (v.json) json(report);
    else console.log(inventoryText(report));
    return;
  }
  if (['add', 'audit', 'install'].includes(cmd!)) {
    ensure(
      !v.prepare && !v.out,
      'Project commands never initiate checkout. Use --project for a site root.',
    );
    const options = { profile: v.profile, offline: v.offline, facts: details.parse(props) };
    const root = v.project ?? process.cwd();
    if (cmd === 'audit' || cmd === 'install') {
      ensure(!arg, 'Use --project PATH to select the project directory.');
      const report =
        cmd === 'audit' ? await auditProject(root, options) : await installProject(root, options);
      json(report);
      if (!report.ok) process.exitCode = 1;
      return;
    }
    if (v.kit) {
      ensure(
        !arg && !v.styles && !v.subsets,
        'A delivered kit has a fixed set of files. Supply the kit ID alone.',
      );
      json(await addKit(root, v.kit, options));
      return;
    }
  }
  const inquiry = cmd === 'inquiry';
  if (inquiry)
    ensure(
      !v.prepare && !v.out && !v.open,
      'Use inquiry alone. It cannot prepare carts, save files or open a checkout.',
    );
  const font = (cmd === 'buy' || cmd === 'add' || inquiry ? pos.slice(1) : pos).join(' ');
  const raw =
    cmd === 'demo'
      ? demoRequest()
      : {
          font,
          styles: split(v.styles),
          subsets: split(v.subsets),
          profile: await savedProfile(),
          use: v.use,
          licenseTerm: v.term,
          swissPlan: v['swiss-plan'],
          licenseClass: v['license-class'],
          sharingExtension: v.sharing ? true : v['no-sharing'] ? false : undefined,
          sellerUrl: v.seller,
          prepareCart: v.prepare,
          newLicense: v['new-license'],
          ...props,
        };
  const request = purchaseSchema.parse(raw);
  if (cmd === 'add') {
    json(await addFont(v.project ?? process.cwd(), request, { offline: v.offline }));
    return;
  }
  const p = inquiry ? await draftInquiry(request) : await requestFont(request);
  if (inquiry) {
    if (!p.font) return v.json ? void json(p) : showPlan(p);
    const draft = p.inquiry;
    ensure(draft, 'No commercial inquiry needed for this listing.');
    if (v.json) json({ ...draft, sent: false });
    else console.log(draft.subject + '\n\n' + draft.body);
    return;
  }
  if (p.kit && v.out) {
    const destination = await exportKit(p.kit.id, v.out, { webOnly });
    if (v.json) {
      json({ ...agentPlan(p), export: { location: destination, webOnly: !!webOnly } });
      return;
    }
    p.kit.location = destination;
  }
  if (v.json) json(agentPlan(p));
  else showPlan(p);
}
run().catch((e) => {
  const code = (e as NodeJS.ErrnoException).code;
  const message =
    e instanceof TypeError && code?.startsWith('ERR_PARSE_ARGS')
      ? e.message
      : code === 'EADDRINUSE'
        ? 'Port in use. Choose a different --port.'
        : code === 'ERR_FS_CP_EEXIST' || code === 'EEXIST'
          ? 'Target exists. Choose an empty output location.'
          : friendly(e);
  if (process.argv.includes('--json')) console.log(JSON.stringify({ error: message }));
  else console.error(message);
  process.exitCode = 1;
});
