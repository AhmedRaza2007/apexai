'use client';

import React, { useState, useEffect } from 'react';
import {
  UserPlus,
  Crown,
  Mail,
  Check,
  Trash2,
  Building,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';
import { Modal } from '@/components/ui/modal';
import {
  createDefaultSubscription,
  getClientSubscription,
  SUBSCRIPTION_PLANS,
  UserSubscriptionState,
} from '@/lib/subscription';

export type TeamRole = 'Owner' | 'Admin' | 'Member' | 'Viewer';

export interface TeamMember {
  id: string;
  name: string;
  email: string;
  role: TeamRole;
  status: 'active' | 'invited';
  joinedDate: string;
}

const STORAGE_KEY_TEAM = 'apexai_workspace_members';

const INITIAL_MEMBERS: TeamMember[] = [
  {
    id: 'mem-1',
    name: 'Executive Lead',
    email: 'founder@apexai.io',
    role: 'Owner',
    status: 'active',
    joinedDate: 'Nov 1, 2026',
  },
  {
    id: 'mem-2',
    name: 'Sarah Chen',
    email: 'sarah.chen@apexai.io',
    role: 'Admin',
    status: 'active',
    joinedDate: 'Nov 8, 2026',
  },
  {
    id: 'mem-3',
    name: 'David Miller',
    email: 'd.miller@growthlabs.co',
    role: 'Member',
    status: 'active',
    joinedDate: 'Nov 15, 2026',
  },
  {
    id: 'mem-4',
    name: 'Elena Rostova',
    email: 'elena@venturemetrics.ai',
    role: 'Member',
    status: 'invited',
    joinedDate: 'Pending Invite',
  },
];

export default function WorkspacePage() {
  const [members, setMembers] = useState<TeamMember[]>([]);
  const [inviteModalOpen, setInviteModalOpen] = useState(false);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<TeamRole>('Member');
  const [inviteName, setInviteName] = useState('');
  const [successBanner, setSuccessBanner] = useState<string | null>(null);
  const [workspaceName] = useState('Apex Enterprise Ventures');
  const [sub, setSub] = useState<UserSubscriptionState>(() => createDefaultSubscription('guest'));

  const plan = SUBSCRIPTION_PLANS[sub.tier];

  useEffect(() => {
    const timer = setTimeout(() => {
      setSub(getClientSubscription());
      try {
        const raw = localStorage.getItem(STORAGE_KEY_TEAM);
        if (raw) {
          setMembers(JSON.parse(raw));
          return;
        }
      } catch {
        // fallback
      }
      setMembers(INITIAL_MEMBERS);
      localStorage.setItem(STORAGE_KEY_TEAM, JSON.stringify(INITIAL_MEMBERS));
    }, 0);
    return () => clearTimeout(timer);
  }, []);

  const saveMembers = (list: TeamMember[]) => {
    setMembers(list);
    try {
      localStorage.setItem(STORAGE_KEY_TEAM, JSON.stringify(list));
    } catch (e) {
      console.warn('Failed saving team members:', e);
    }
  };

  const handleInvite = (e: React.FormEvent) => {
    e.preventDefault();
    if (!inviteEmail.trim()) return;

    const newMember: TeamMember = {
      id: `mem-${Date.now()}`,
      name: inviteName.trim() || inviteEmail.split('@')[0],
      email: inviteEmail.trim(),
      role: inviteRole,
      status: 'invited',
      joinedDate: new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }),
    };

    const updated = [...members, newMember];
    saveMembers(updated);
    setInviteEmail('');
    setInviteName('');
    setInviteModalOpen(false);
    setSuccessBanner(`Invitation sent to ${newMember.email} with ${newMember.role} privileges.`);
    setTimeout(() => setSuccessBanner(null), 5000);
  };

  const handleRemoveMember = (id: string) => {
    const target = members.find((m) => m.id === id);
    if (target?.role === 'Owner') {
      alert('The workspace owner cannot be removed.');
      return;
    }
    if (confirm(`Remove ${target?.name} (${target?.email}) from workspace?`)) {
      const updated = members.filter((m) => m.id !== id);
      saveMembers(updated);
    }
  };

  const handleRoleChange = (id: string, newRole: TeamRole) => {
    const updated = members.map((m) => (m.id === id ? { ...m, role: newRole } : m));
    saveMembers(updated);
  };

  return (
    <div className="space-y-8 pb-12">
      {/* Workspace Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-slate-800/80 pb-6">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-600/20 text-blue-400 border border-blue-500/30">
              <Building className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-white">{workspaceName}</h1>
                <Badge variant="info" className="text-[10px] py-0 px-2 font-semibold">
                  {plan.name} Tier
                </Badge>
              </div>
              <p className="text-xs text-slate-400 mt-0.5">
                Centralized workspace for collaborative prompt architectures, shared reports, and member governance.
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <Button
            onClick={() => setInviteModalOpen(true)}
            variant="primary"
            size="sm"
            leftIcon={<UserPlus className="h-4 w-4" />}
          >
            Invite Teammate
          </Button>
        </div>
      </div>

      {/* Success Notification */}
      {successBanner && (
        <div className="flex items-center gap-3 rounded-xl border border-emerald-500/40 bg-emerald-950/40 p-4 text-xs text-emerald-200">
          <Check className="h-4 w-4 text-emerald-400 shrink-0" />
          <span>{successBanner}</span>
        </div>
      )}

      {/* Metrics Row */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
        <Card className="border-slate-800 bg-slate-900/60">
          <CardHeader className="pb-2">
            <CardDescription className="text-xs">Team Seats Utilized</CardDescription>
            <CardTitle className="text-2xl font-bold text-white mt-1">
              {members.length} <span className="text-xs font-normal text-slate-400">/ 10 Seats</span>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
              <div
                className="h-full bg-blue-500 rounded-full"
                style={{ width: `${Math.min(100, (members.length / 10) * 100)}%` }}
              />
            </div>
            <p className="text-[11px] text-slate-400 mt-2">Unlimited seat expansions available on Enterprise</p>
          </CardContent>
        </Card>

        <Card className="border-slate-800 bg-slate-900/60">
          <CardHeader className="pb-2">
            <CardDescription className="text-xs">Shared AI Concurrency</CardDescription>
            <CardTitle className="text-2xl font-bold text-emerald-400 mt-1">Dedicated Cluster</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-[11px] text-slate-400">
              Low-latency priority queues active across Claude 3.5 Sonnet, GPT-4o, and Gemini Flash.
            </p>
          </CardContent>
        </Card>

        <Card className="border-slate-800 bg-slate-900/60">
          <CardHeader className="pb-2">
            <CardDescription className="text-xs">Shared Studio Assets</CardDescription>
            <CardTitle className="text-2xl font-bold text-white mt-1">
              {sub.videoCreditsBalance} <span className="text-xs font-normal text-slate-400">Video Credits</span>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-[11px] text-slate-400">Pooled credit pool accessible by all verified workspace members.</p>
          </CardContent>
        </Card>
      </div>

      {/* Team Roster Table */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/50 backdrop-blur-md overflow-hidden">
        <div className="border-b border-slate-800/80 px-6 py-4 flex items-center justify-between">
          <div>
            <h3 className="text-base font-semibold text-white">Active Members & Collaborators</h3>
            <p className="text-xs text-slate-400">Manage permissions, access tiers, and invitations</p>
          </div>
          <span className="text-xs text-slate-400 font-mono">{members.length} Total Users</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-950/60 text-slate-400 uppercase text-[10px] tracking-wider border-b border-slate-800">
              <tr>
                <th className="px-6 py-3 font-semibold">User</th>
                <th className="px-6 py-3 font-semibold">Role</th>
                <th className="px-6 py-3 font-semibold">Status</th>
                <th className="px-6 py-3 font-semibold">Joined Date</th>
                <th className="px-6 py-3 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {members.map((member) => (
                <tr key={member.id} className="hover:bg-slate-900/80 transition-colors">
                  <td className="px-6 py-3.5">
                    <div className="flex items-center gap-3">
                      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-blue-600/30 text-blue-300 font-semibold text-xs border border-blue-500/30">
                        {member.name.slice(0, 2).toUpperCase()}
                      </div>
                      <div>
                        <p className="font-semibold text-white">{member.name}</p>
                        <p className="text-[11px] text-slate-400">{member.email}</p>
                      </div>
                    </div>
                  </td>
                  <td className="px-6 py-3.5">
                    {member.role === 'Owner' ? (
                      <span className="inline-flex items-center gap-1 rounded bg-amber-500/20 px-2 py-0.5 text-[10px] font-semibold text-amber-300 border border-amber-500/30">
                        <Crown className="h-3 w-3" /> Owner
                      </span>
                    ) : (
                      <select
                        value={member.role}
                        onChange={(e) => handleRoleChange(member.id, e.target.value as TeamRole)}
                        className="rounded-lg border border-slate-800 bg-slate-950 px-2 py-1 text-xs text-slate-200 focus:border-blue-500 focus:outline-none"
                      >
                        <option value="Admin">Admin</option>
                        <option value="Member">Member</option>
                        <option value="Viewer">Viewer</option>
                      </select>
                    )}
                  </td>
                  <td className="px-6 py-3.5">
                    <Badge
                      variant={member.status === 'active' ? 'success' : 'warning'}
                      className="text-[10px] py-0 px-2"
                    >
                      {member.status === 'active' ? 'Active' : 'Invited'}
                    </Badge>
                  </td>
                  <td className="px-6 py-3.5 text-slate-400">{member.joinedDate}</td>
                  <td className="px-6 py-3.5 text-right">
                    {member.role !== 'Owner' && (
                      <button
                        onClick={() => handleRemoveMember(member.id)}
                        title="Remove member"
                        className="rounded p-1 text-slate-500 hover:text-red-400 hover:bg-slate-800 transition-colors"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Invite Member Modal */}
      {inviteModalOpen && (
        <Modal
          isOpen={inviteModalOpen}
          onClose={() => setInviteModalOpen(false)}
          title="Invite Teammate to Workspace"
          description="Grant access to your company's shared AI studios, custom knowledge base, and credit pool."
        >
          <form onSubmit={handleInvite} className="space-y-4 pt-2">
            <div>
              <label className="text-xs font-medium text-slate-300 block mb-1">Full Name</label>
              <input
                type="text"
                value={inviteName}
                onChange={(e) => setInviteName(e.target.value)}
                placeholder="e.g. Alex Morgan"
                className="w-full rounded-xl border border-slate-800 bg-slate-950 px-3.5 py-2.5 text-xs text-white placeholder-slate-500 focus:border-blue-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="text-xs font-medium text-slate-300 block mb-1">Email Address *</label>
              <input
                type="email"
                required
                value={inviteEmail}
                onChange={(e) => setInviteEmail(e.target.value)}
                placeholder="colleague@company.com"
                className="w-full rounded-xl border border-slate-800 bg-slate-950 px-3.5 py-2.5 text-xs text-white placeholder-slate-500 focus:border-blue-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="text-xs font-medium text-slate-300 block mb-1">Role & Permissions</label>
              <select
                value={inviteRole}
                onChange={(e) => setInviteRole(e.target.value as TeamRole)}
                className="w-full rounded-xl border border-slate-800 bg-slate-950 px-3.5 py-2.5 text-xs text-slate-200 focus:border-blue-500 focus:outline-none"
              >
                <option value="Admin">Admin (Can manage members and full billing)</option>
                <option value="Member">Member (Can generate, chat, and create reports)</option>
                <option value="Viewer">Viewer (Read-only access to library & documents)</option>
              </select>
            </div>

            <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-800">
              <Button type="button" variant="ghost" size="sm" onClick={() => setInviteModalOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" size="sm" leftIcon={<Mail className="h-3.5 w-3.5" />}>
                Send Invitation
              </Button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
