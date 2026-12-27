import { useSession } from "../session";
import { Card, Copy, ErrorBox, fmtDate, useLoad } from "../ui";

export default function ProfilePage() {
  const { api, expiresAt } = useSession();
  const me = useLoad(() => api.me(), [api]);
  return (
    <div className="narrow">
      <h1>Profile</h1>
      <ErrorBox error={me.error} />
      {me.data && (
        <Card>
          <dl className="kv">
            <dt>Name</dt><dd>{me.data.name}</dd>
            <dt>Email</dt><dd>{me.data.email}</dd>
            <dt>User ID</dt>
            <dd className="row">
              <code>{me.data.id}</code> <Copy text={me.data.id} />
            </dd>
            <dt>Session expires</dt><dd>{expiresAt ? fmtDate(new Date(expiresAt).toISOString()) : "—"}</dd>
          </dl>
          <p className="muted small">Give your User ID to a team admin so they can add you to their team.</p>
        </Card>
      )}
    </div>
  );
}
