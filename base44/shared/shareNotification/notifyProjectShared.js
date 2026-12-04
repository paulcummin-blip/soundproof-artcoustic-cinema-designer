// NOTIFY-01: notify the Artcoustic recipient when a dealer's sharing grant
// becomes active. Runs strictly AFTER sharing has succeeded and never throws:
// every failure is reported through onFailure and otherwise swallowed, so a
// delivery problem can never prevent or reverse sharing.

export const NOTIFY_RECIPIENT = {
  userId: '6a830b2bf5c2a90e258e4ba5',
  email: 'paul@artcoustic.com',
};
export const APP_LINK = 'https://soundproofcinemadesigner.com/Projects';

export async function notifyProjectShared({ entities, pair, grantId, generation, send, onFailure }) {
  const fail = async (detail, extra = {}) => {
    try { await onFailure?.({ detail, projectId: pair?.projectId ?? null, accountId: pair?.owner?.account ?? null, ...extra }); } catch { /* never loop */ }
    return { sent: false, reason: 'failed' };
  };
  try {
    if (!pair || pair.recipient?.user !== NOTIFY_RECIPIENT.userId || !grantId || !Number.isSafeInteger(generation)) {
      return { sent: false, reason: 'not_applicable' };
    }
    // Only the intended Paul account, and only when he has not opted out.
    const users = await entities.User.filter({ id: NOTIFY_RECIPIENT.userId }, '-created_date', 2);
    const recipient = Array.isArray(users) && users.length === 1 ? users[0] : null;
    if (!recipient || String(recipient.email || '').trim().toLowerCase() !== NOTIFY_RECIPIENT.email) {
      return { sent: false, reason: 'recipient_mismatch' };
    }
    if (recipient.share_push_notifications === false) return { sent: false, reason: 'opted_out' };

    // One notification per activation: claim this grant generation atomically.
    // Repeated share requests find it already claimed; a genuine re-share after
    // revocation carries a new generation and is claimed afresh.
    const claim = await entities.ProjectSharePilotGrant.updateMany(
      { id: grantId, active: true, generation, notified_generation: { $ne: generation } },
      { $set: { notified_generation: generation } },
    );
    if (claim?.updated !== 1) return { sent: false, reason: 'already_notified' };

    const [accounts, projects] = await Promise.all([
      entities.Account.filter({ id: pair.owner.account }, '-created_date', 2),
      entities.Project.filter({ id: pair.projectId }, '-created_date', 2),
    ]);
    const dealer = accounts?.length === 1 ? accounts[0].name : null;
    const project = projects?.length === 1 ? projects[0].name : null;
    const result = await send({
      title: 'New project shared',
      message: `${dealer || 'A dealer'} has shared ${project || 'a project'} with you.`,
      url: APP_LINK,
      urlTitle: 'Open Sound Proof',
    });
    if (!result?.ok) return await fail(result?.detail || 'Delivery failed.');
    return { sent: true };
  } catch (error) {
    return await fail(`Notification step failed: ${String(error?.name || 'error').slice(0, 60)}`);
  }
}