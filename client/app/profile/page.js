import ProfileView from "@/components/ProfileView";

// The watchlist is private and loaded in the browser, so the page itself is generic and not indexed.
export function generateMetadata() {
  return { title: "Your profile", robots: { index: false, follow: false } };
}

export default function ProfilePage() {
  return <ProfileView />;
}
