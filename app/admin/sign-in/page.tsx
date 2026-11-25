import { googleEnabled } from "@/lib/auth";
import { AdminSignInForm } from "./sign-in-form";

export default async function AdminSignInPage({ searchParams }: { searchParams: Promise<{ failed?: string }> })
{
  const { failed } = await searchParams;
  return <AdminSignInForm google={googleEnabled()} failed={failed === "1"} />;
}
