import { Outlet, NavLink } from "react-router-dom";
import { useAdminAuth } from "../auth/AdminAuthContext";

const navItems = [
  { to: "/dashboard", icon: "📊", label: "Overview" },
  { to: "/tournaments", icon: "🏆", label: "Tournaments" },
  { to: "/players", icon: "👥", label: "Players" },
  { to: "/matches", icon: "⚔️", label: "Matches" },
  { to: "/settings", icon: "☰", label: "More" },
];

export default function DashboardLayout() {
  const { signOut } = useAdminAuth();

  return (
    <div className="min-h-dvh flex flex-col">
      <header className="sticky top-0 z-50 bg-black/80 backdrop-blur-xl border-b border-blue-500/30">
        <div className="px-4 py-3 flex items-center justify-between">
          <div>
            <h1 className="text-lg font-black bg-gradient-to-r from-blue-400 to-purple-500 bg-clip-text text-transparent">
              CLASH ARENA
            </h1>
            <p className="text-xs text-amber-400 font-semibold">SUPER ADMIN</p>
          </div>
          <button
            onClick={signOut}
            className="px-3 py-1.5 rounded-lg bg-red-500/10 border border-red-500/30 text-red-400 text-xs font-semibold"
          >
            Logout
          </button>
        </div>
      </header>

      <main className="flex-1 px-4 py-4 pb-24 overflow-y-auto">
        <Outlet />
      </main>

      <nav className="fixed bottom-0 left-0 right-0 bg-black/90 backdrop-blur-xl border-t border-blue-500/30 pb-safe">
        <div className="grid grid-cols-5 gap-1 px-2 py-2">
          {navItems.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) =>
                `flex flex-col items-center gap-1 py-2 px-1 rounded-lg transition ${
                  isActive
                    ? "bg-gradient-to-t from-blue-600/30 to-purple-600/30 text-blue-400"
                    : "text-gray-400 hover:text-gray-300"
                }`
              }
            >
              <span className="text-lg">{item.icon}</span>
              <span className="text-[10px] font-medium">{item.label}</span>
            </NavLink>
          ))}
        </div>
      </nav>
    </div>
  );
}
