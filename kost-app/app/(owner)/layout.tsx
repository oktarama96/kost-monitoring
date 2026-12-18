import Navbar from "@/components/Navbar";
import Providers from "@/components/Providers";

export default function OwnerLayout({ children }: { children: React.ReactNode }) {
  return (
    <Providers>
      <div className="min-h-screen bg-background">
        <Navbar />
        <main>
          <div className="page-frame page-body">{children}</div>
        </main>
      </div>
    </Providers>
  );
}
