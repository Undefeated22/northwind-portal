import { redirect } from "next/navigation";

/** The public marketing site lands in phase 06; the portal is the product for now. */
export default function Home() {
  redirect("/app");
}
