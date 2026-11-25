import { AdminHeader } from "../admin-header";
import { ForbiddenGate } from "../forbidden-gate";
import { pageAdmin } from "../page-admin";

/**
 * The gate is for the person, not for security: layouts don't re-run on
 * client navigation, so every page and server action resolves the admin
 * again itself.
 */
export default async function GatedLayout({ children }: { children: React.ReactNode })
{
  const admin = await pageAdmin();
  if (!admin) {
    return <ForbiddenGate />;
  }
  return (
    <>
      <AdminHeader email={admin.email} />
      {children}
    </>
  );
}
