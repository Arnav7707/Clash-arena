import { useNavigate } from "react-router-dom";

export default function SettingsPage() {
  const navigate = useNavigate();
  
  const menuItems = [
    { label: "AI Assistant", icon: "🤖", path: "/ai-assistant", desc: "Super Admin AI with Emergency Stop" },
    { label: "Audit Logs", icon: "📋", path: "/audit", desc: "View admin activity" },
    { label: "Support Tickets", icon: "🎫", path: "/support", desc: "Manage support requests" },
    { label: "Notifications", icon: "🔔", path: "/notifications", desc: "Send announcements" },
  ];
  
  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-xl font-bold mb-1">More Options</h2>
        <p className="text-sm text-gray-400">Additional admin features</p>
      </div>
      
      <div className="space-y-2">
        {menuItems.map((item) => (
          <button
            key={item.path}
            onClick={() => navigate(item.path)}
            className="w-full p-4 rounded-xl border border-blue-500/30 bg-gradient-to-br from-blue-950/40 to-purple-950/40 text-left hover:border-blue-400/50 transition"
          >
            <div className="flex items-center gap-3">
              <span className="text-2xl">{item.icon}</span>
              <div className="flex-1">
                <div className="font-semibold">{item.label}</div>
                <div className="text-xs text-gray-400">{item.desc}</div>
              </div>
              <span className="text-gray-500">›</span>
            </div>
          </button>
        ))}
      </div>
    </div>
  );
}
