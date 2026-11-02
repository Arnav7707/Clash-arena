import { useEffect, useState } from "react";
import { getSupabase } from "../lib/supabase";

export default function OverviewPage() {
  const [stats, setStats] = useState({
    players: 0,
    tournaments: 0,
    activeTournaments: 0,
    withdrawals: 0,
    pendingWithdrawals: 0,
  });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchStats();
  }, []);

  async function fetchStats() {
    try {
      const supabase = getSupabase();
      const [playersRes, tournamentsRes, withdrawalsRes] = await Promise.all([
        supabase.from("profiles").select("id", { count: "exact", head: true }),
        supabase.from("tournaments").select("id", { count: "exact", head: true }),
        supabase.from("withdrawals").select("id", { count: "exact", head: true }),
      ]);

      const { count: pendingCount } = await supabase
        .from("withdrawals")
        .select("id", { count: "exact", head: true })
        .eq("status", "requested");

      const { count: activeCount } = await supabase
        .from("tournaments")
        .select("id", { count: "exact", head: true })
        .eq("status", "published");

      setStats({
        players: playersRes.count || 0,
        tournaments: tournamentsRes.count || 0,
        activeTournaments: activeCount || 0,
        withdrawals: withdrawalsRes.count || 0,
        pendingWithdrawals: pendingCount || 0,
      });
    } catch (error) {
      console.error("Error fetching stats:", error);
    } finally {
      setLoading(false);
    }
  }

  const statCards = [
    { label: "Total Players", value: stats.players, color: "from-blue-500 to-cyan-500", icon: "👥" },
    { label: "Tournaments", value: stats.tournaments, color: "from-purple-500 to-pink-500", icon: "🏆" },
    { label: "Active", value: stats.activeTournaments, color: "from-green-500 to-emerald-500", icon: "⚡" },
    { label: "Withdrawals", value: stats.withdrawals, color: "from-amber-500 to-orange-500", icon: "💰" },
    { label: "Pending", value: stats.pendingWithdrawals, color: "from-red-500 to-rose-500", icon: "⏳" },
  ];

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-xl font-bold mb-1">Dashboard Overview</h2>
        <p className="text-sm text-gray-400">Live statistics from Supabase</p>
      </div>

      <div className="grid grid-cols-2 gap-3">
        {statCards.map((card) => (
          <div
            key={card.label}
            className="relative overflow-hidden rounded-xl border border-blue-500/30 bg-gradient-to-br from-blue-950/40 to-purple-950/40 p-4"
          >
            <div className={`absolute top-0 right-0 w-20 h-20 bg-gradient-to-br ${card.color} opacity-10 rounded-full blur-2xl`} />
            <div className="relative">
              <div className="flex items-center justify-between mb-2">
                <span className="text-2xl">{card.icon}</span>
              </div>
              <div className="text-2xl font-bold mb-1">
                {loading ? "..." : card.value.toLocaleString()}
              </div>
              <div className="text-xs text-gray-400">{card.label}</div>
            </div>
          </div>
        ))}
      </div>

      <div className="rounded-xl border border-blue-500/30 bg-gradient-to-br from-blue-950/40 to-purple-950/40 p-4">
        <h3 className="font-semibold mb-2 flex items-center gap-2">
          <span>🤖</span> Super Admin AI Assistant
        </h3>
        <p className="text-sm text-gray-400 mb-3">
          OpenRouter powered AI with Emergency Stop & Audit Logs
        </p>
        <div className="text-xs text-green-400 flex items-center gap-1">
          <span className="w-2 h-2 bg-green-400 rounded-full animate-pulse"></span>
          Available via AI Assistant tab
        </div>
      </div>
    </div>
  );
}
