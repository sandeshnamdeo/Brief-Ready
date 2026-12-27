process.env.NODE_ENV = 'test';

const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');

const { normaliseData, verifyEvidence } = require('../src/services/verifier');
const { detectContradictions } = require('../src/services/contradiction');
const { computeScopeRisk } = require('../src/services/riskScorer');
const { applyReconciliation } = require('../src/services/reconciler');
const { extractJson } = require('../src/services/gemini');
const { app, resetMemoryStore } = require('../server');

describe('Verifier Service', () => {
  it('keeps verbatim quotes (including smart-quote normalization) and downgrades hallucinations', () => {
    const msg = "We need a 3-page website for our bakery — it's urgent.";
    const raw = normaliseData(
      {
        confirmed: [
          { item: '3-page website', evidence: '3-page website' },
          { item: 'Urgent delivery', evidence: 'it’s urgent' },
          { item: 'Stripe checkout', evidence: 'Stripe payment gateway' }
        ]
      },
      'Website Development'
    );

    const verified = verifyEvidence(raw, msg);
    assert.equal(verified.confirmed.length, 2);
    assert.equal(verified.alerts.length, 1);
    assert.equal(verified.alerts[0].item, 'Stripe checkout');
    assert.equal(verified.unclear.length, 1);
    assert.equal(verified.unclear[0].flag, true);
  });

  it('fills missing extraction and category template fields with Not Specified', () => {
    const d = normaliseData({}, 'Website Development');
    assert.equal(d.extraction.budget, 'Not Specified');
    assert.equal(d.templateFields['Number of pages'], 'Not Specified');
    assert.ok(Array.isArray(d.contradictions));
  });
});

describe('Hybrid Contradiction Detection Service', () => {
  it('detects page, budget, timeline, and static-vs-dynamic conflicts while rejecting fake AI conflicts', () => {
    const conflictingMsg =
      'We need a simple static 3-page website with no backend by tomorrow. Budget is ₹15,000. ' +
      'Actually we need 6 pages with an admin panel and payment gateway, no rush on timeline, budget around ₹45,000.';

    const conflicts = detectContradictions(conflictingMsg, [
      { topic: 'Hallucinated Conflict', quoteA: 'Not in text', quoteB: 'Also fabricated' }
    ]);

    const topics = conflicts.map((c) => c.topic);
    assert.equal(conflicts.length, 4);
    assert.ok(topics.some((t) => t.includes('Page')));
    assert.ok(topics.some((t) => t.includes('Budget')));
    assert.ok(topics.some((t) => t.includes('Timeline')));
    assert.ok(topics.some((t) => t.includes('Technical')));
    assert.ok(!topics.includes('Hallucinated Conflict'));
  });

  it('produces zero false positives on normal ranges', () => {
    const cleanMsg =
      'We need a 3-5 page portfolio website with a budget of ₹15,000 to ₹20,000 delivered in 2-3 weeks.';
    const conflicts = detectContradictions(cleanMsg, []);
    assert.equal(conflicts.length, 0);
  });
});

describe('Explainable Scope Risk Engine', () => {
  it('scores Low, Medium, and High risk deterministically without double-counting flagged unclear items', () => {
    const low = computeScopeRisk({
      extraction: {
        projectType: 'Portfolio Website',
        features: 'Contact form',
        deliverables: '3 HTML pages',
        deadline: 'May 10',
        budget: '₹20,000',
        content: 'Client provides copy'
      }
    });
    assert.equal(low.level, 'Low');
    assert.equal(low.score, 0);

    const med = computeScopeRisk({
      alerts: [{ item: 'Fake claim' }],
      unclear: [
        { item: 'Fake claim', flag: true },
        { item: 'modern', flag: false }
      ],
      extraction: {
        projectType: 'Website',
        features: 'Landing page',
        deliverables: 'Website'
      }
    });
    assert.equal(med.level, 'Medium');
    assert.equal(med.metrics.vagueTermsCount, 1);
    assert.equal(med.metrics.unsupportedClaimsCount, 1);

    const high = computeScopeRisk({
      contradictions: [
        { topic: 'Budget Conflict', severity: 'High' },
        { topic: 'Timeline Conflict', severity: 'High' }
      ],
      scopeCreepAlerts: [{ item: 'Mobile app', severity: 'High' }],
      extraction: { projectType: 'Website' }
    });
    assert.equal(high.level, 'High');
    assert.ok(high.score >= 60);
    assert.ok(high.breakdown.length >= 2);
  });
});

describe('Multi-Turn Reconciliation & Gemini JSON Parser', () => {
  it('verifies follow-up quotes, detects scope creep & cross-turn conflicts, and computes deltas', () => {
    const existing = normaliseData(
      {
        missing: [{ item: 'Project deadline' }, { item: 'Budget' }],
        extraction: { projectType: 'Portfolio Website' },
        questions: [
          { category: 'Budget', priority: 'High', status: 'Pending', text: 'What is your budget?' },
          { category: 'Timeline', priority: 'High', status: 'Pending', text: 'What is your deadline?' }
        ]
      },
      'Website Development'
    );

    const reply =
      'Our budget is ₹25,000 and we need it by May 20. Also please add a Razorpay payment gateway.';

    const { data, diff } = applyReconciliation({
      existingData: existing,
      originalMessage: 'Need a 3-page portfolio website for ₹15,000.',
      clientReply: reply,
      nextVersion: 2,
      category: 'Website Development',
      aiResult: {
        summary: 'Client confirmed budget and deadline and requested payments.',
        resolvedQuestions: [
          { questionIndex: 0, status: 'Confirmed', answer: '₹25,000', evidence: 'budget is ₹25,000' },
          { questionIndex: 1, status: 'Confirmed', answer: 'Fake', evidence: 'non-existent quote' }
        ],
        extractionUpdates: { budget: '₹25,000', deadline: 'May 20' },
        newConfirmed: [
          { item: 'Budget ₹25,000', evidence: 'budget is ₹25,000' },
          { item: 'Hallucinated item', evidence: 'fabricated quote' }
        ]
      }
    });

    assert.equal(diff.resolvedQuestions.length, 1);
    assert.equal(data.questions[0].status, 'Confirmed');
    assert.equal(data.questions[1].status, 'Pending');
    assert.equal(data.alerts.length, 1);
    assert.ok(data.scopeCreepAlerts.length >= 1);
    assert.ok(data.contradictions.length >= 1);
    assert.ok(diff.completenessDelta.afterPct > diff.completenessDelta.beforePct);
  });

  it('extracts JSON wrapped in markdown fences', () => {
    const parsed = extractJson('```json\n{"ok": true}\n```');
    assert.equal(parsed.ok, true);
  });
});

describe('Express API Integration (Offline In-Memory Mode)', () => {
  let server;
  let baseUrl;

  before(async () => {
    await new Promise((resolve) => {
      server = app.listen(0, () => {
        baseUrl = `http://127.0.0.1:${server.address().port}`;
        resolve();
      });
    });
  });

  after(async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  beforeEach(() => {
    resetMemoryStore();
  });

  it('returns healthy status from GET /api/health', async () => {
    const res = await fetch(`${baseUrl}/api/health`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.status, 'ok');
    assert.equal(body.db.mode, 'memory');
  });

  it('rejects malformed JSON, missing message, and declined consent with 400', async () => {
    const badJson = await fetch(`${baseUrl}/api/analyses`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{invalid-json'
    });
    assert.equal(badJson.status, 400);

    const shortMsg = await fetch(`${baseUrl}/api/analyses`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'Test', message: 'hi' })
    });
    assert.equal(shortMsg.status, 400);

    const noConsent = await fetch(`${baseUrl}/api/analyses`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'Test', message: 'Need a 3 page site', consentAccepted: false })
    });
    assert.equal(noConsent.status, 400);
  });

  it('supports import, get, patch versioning, tokenized read-only share, revoke, and delete', async () => {
    // 1. Import initial brief
    const impRes = await fetch(`${baseUrl}/api/analyses/import`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        items: [
          {
            id: 1001,
            title: 'Bakery Website',
            cat: 'Website Development',
            msg: 'Need a simple static 3-page website with no backend. Actually add an admin panel.',
            version: 1,
            data: { extraction: { projectType: 'Website' } }
          }
        ]
      })
    });
    assert.equal(impRes.status, 201);
    const impBody = await impRes.json();
    assert.equal(impBody.imported, 1);
    assert.equal(impBody.items[0].data.contradictions.length, 1);

    // 2. Duplicate import rejected when non-empty
    const dupRes = await fetch(`${baseUrl}/api/analyses/import`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ items: [] })
    });
    assert.equal(dupRes.status, 409);

    // 3. PATCH updates fields, bumps version, and returns diff
    const patchRes = await fetch(`${baseUrl}/api/analyses/1001`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        extraction: { budget: '₹30,000', deadline: 'June 1' }
      })
    });
    assert.equal(patchRes.status, 200);
    const patched = await patchRes.json();
    assert.equal(patched.version, 2);
    assert.equal(patched.data.extraction.budget, '₹30,000');
    assert.equal(patched.lastDiff.updatedFields.length, 2);
    assert.equal(patched.versionHistory.length, 2);

    // 4. Create share token and verify public read-only view strips private fields
    const shareRes = await fetch(`${baseUrl}/api/analyses/1001/share`, { method: 'POST' });
    assert.equal(shareRes.status, 201);
    const { shareToken } = await shareRes.json();
    assert.match(shareToken, /^[a-f0-9]{32}$/);

    const pubRes = await fetch(`${baseUrl}/api/share/${shareToken}`);
    assert.equal(pubRes.status, 200);
    const pub = await pubRes.json();
    assert.equal(pub.title, 'Bakery Website');
    assert.equal(pub.msg, undefined);
    assert.equal(pub.versionHistory, undefined);

    // 5. Revoke share token -> 404
    const revRes = await fetch(`${baseUrl}/api/analyses/1001/share`, { method: 'DELETE' });
    assert.equal(revRes.status, 200);
    const afterRevRes = await fetch(`${baseUrl}/api/share/${shareToken}`);
    assert.equal(afterRevRes.status, 404);

    // 6. Bulk delete requires confirm=true
    const unconfirmedDel = await fetch(`${baseUrl}/api/analyses`, { method: 'DELETE' });
    assert.equal(unconfirmedDel.status, 400);

    const confirmedDel = await fetch(`${baseUrl}/api/analyses?confirm=true`, { method: 'DELETE' });
    assert.equal(confirmedDel.status, 200);
    const delBody = await confirmedDel.json();
    assert.equal(delBody.deletedCount, 1);
  });

  it('isolates briefs per X-Workspace-Id while keeping public share links readable', async () => {
    resetMemoryStore();
    const wsA = 'ws_alpha_test_1001';
    const wsB = 'ws_beta_test_2002';

    // 1. Workspace A imports a private brief
    const impRes = await fetch(`${baseUrl}/api/analyses/import`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Workspace-Id': wsA },
      body: JSON.stringify({
        items: [
          {
            id: 2001,
            title: 'Private Alpha Brief',
            cat: 'Website Development',
            msg: 'Need a 4-page website for ?35,000.',
            data: {
              summary: '4-page website brief',
              extraction: { projectType: 'Website', budget: '?35,000' }
            }
          }
        ]
      })
    });
    assert.equal(impRes.status, 201);

    // 2. Workspace B sees 0 briefs and gets 404 on GET, PATCH, DELETE
    const listB = await fetch(`${baseUrl}/api/analyses`, {
      headers: { 'X-Workspace-Id': wsB }
    }).then((r) => r.json());
    assert.equal(listB.items.length, 0);

    assert.equal(
      (await fetch(`${baseUrl}/api/analyses/2001`, { headers: { 'X-Workspace-Id': wsB } })).status,
      404
    );
    assert.equal(
      (await fetch(`${baseUrl}/api/analyses/2001`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', 'X-Workspace-Id': wsB },
        body: JSON.stringify({ title: 'Hijacked' })
      })).status,
      404
    );
    assert.equal(
      (await fetch(`${baseUrl}/api/analyses/2001`, {
        method: 'DELETE',
        headers: { 'X-Workspace-Id': wsB }
      })).status,
      404
    );

    // 3. Workspace B clearing its own workspace does not touch Workspace A
    const clearB = await fetch(`${baseUrl}/api/analyses?confirm=true`, {
      method: 'DELETE',
      headers: { 'X-Workspace-Id': wsB }
    }).then((r) => r.json());
    assert.equal(clearB.deletedCount, 0);

    const listA = await fetch(`${baseUrl}/api/analyses`, {
      headers: { 'X-Workspace-Id': wsA }
    }).then((r) => r.json());
    assert.equal(listA.items.length, 1);

    // 4. Share token created by Workspace A is readable by anyone without leaking workspaceId or msg
    const shareRes = await fetch(`${baseUrl}/api/analyses/2001/share`, {
      method: 'POST',
      headers: { 'X-Workspace-Id': wsA }
    });
    assert.equal(shareRes.status, 201);
    const { shareToken } = await shareRes.json();

    const pubRes = await fetch(`${baseUrl}/api/share/${shareToken}`);
    assert.equal(pubRes.status, 200);
    const pub = await pubRes.json();
    assert.equal(pub.title, 'Private Alpha Brief');
    assert.equal(pub.msg, undefined);
    assert.equal(pub.workspaceId, undefined);
  });
});
