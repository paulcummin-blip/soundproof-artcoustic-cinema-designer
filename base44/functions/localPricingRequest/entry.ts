import { createClientFromRequest } from 'npm:@base44/sdk@0.8.52';
import { resolveAccountAccess } from '../../shared/accountAccessAuthority.js';
import { readAlertConfig } from '../../shared/systemHealth/incidentIdentityResolver.js';
import { MAX_FILE_BYTES, RequestError, TERRITORIES } from '../../shared/localPricing/requestRules.js';
import { ADMIN_ACTIONS, createLocalPricing } from '../../shared/localPricing/requestService.js';

/** ADI-INT-01C. Collects local-pricing requests. Everything but sending one is for master administrators. */
export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    const access = await resolveAccountAccess(base44, user);
    if (access?.allowed !== true) return Response.json({ error: 'Your account does not have access.' }, { status: 403 });

    const { action, ...input } = await req.json().catch(() => ({}));
    const service = base44.asServiceRole;
    const sign = async (file_uri, expires_in) => (await service.integrations.Core.CreateFileSignedUrl({ file_uri, expires_in })).signed_url;

    const pricing = createLocalPricing({
      requests: service.entities.LocalPricingRequest,
      accounts: service.entities.Account,
      signFile: (uri) => sign(uri, 300),
      readFile: async (uri) => {
        const unreadable = new RequestError('The attachment could not be read. Choose the file again.');
        if (typeof uri !== 'string' || !uri || uri.length > 1000) throw unreadable;
        const url = await sign(uri, 60).catch(() => { throw unreadable; });
        const response = await fetch(url, { signal: AbortSignal.timeout(30000) });
        if (!response.ok) throw unreadable;
        if (Number(response.headers.get('content-length')) > MAX_FILE_BYTES) throw new RequestError('Attach a file of up to 10 MB.', 413);
        return new Uint8Array(await response.arrayBuffer());
      },
      // The existing administrator alert recipients and switch. Plain text, so nothing typed in the form can become markup.
      notify: async (row) => {
        const config = await readAlertConfig(service);
        if (!config.enabled || !config.recipients?.length) return 'not_required';
        const territory = TERRITORIES.find((t) => t.code === row.territory)?.label || row.territory;
        const text = ['A request for local pricing has been received.', '',
          `Distributor or company: ${row.company_name}`, `Account: ${row.account_name || 'Sound Proof administrator'}`, `Territory: ${territory}`, `Currency: ${row.currency}`,
          `Contact: ${row.contact_name}, ${row.email}`, `Attachment: ${row.attachment ? 'Yes' : 'No'}`, '',
          'Open the request: https://soundproofcinemadesigner.com/admin/local-pricing'].join('\n');
        const sent = await Promise.all(config.recipients.map((to) => service.integrations.Core.SendEmail({ to, subject: `Local pricing request: ${territory}`, text, category: 'transactional' })
          .then((r) => r?.success !== false, () => false)));
        // Reached one administrator: sending again would only repeat it to them.
        return sent.some(Boolean) ? 'sent' : 'failed';
      },
    });

    if (action === 'options') return Response.json(await pricing.options(access, user));
    if (action === 'submit') return Response.json(await pricing.submit(access, user, input));
    if (!ADMIN_ACTIONS.includes(action)) return Response.json({ error: 'Unknown action.' }, { status: 400 });
    if (access.isMasterAdmin !== true) return Response.json({ error: 'Administrator access required.' }, { status: 403 });
    return Response.json(await pricing[action](input, user));
  } catch (error) {
    if (error instanceof RequestError) return Response.json({ error: error.message }, { status: error.status });
    console.error('localPricingRequest', error?.message);
    return Response.json({ error: 'Your request could not be completed. Try again.' }, { status: 500 });
  }
}