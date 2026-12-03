/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useMemo } from 'react';
import {
  User,
  Users,
  Layers,
  ShieldCheck,
  Shield,
  Activity,
  Stethoscope,
  Search,
  Plus,
  X,
  Check,
  Minus,
  ChevronLeft,
  ChevronRight,
  MoreVertical,
  Pencil,
  Trash2,
  Lock,
  Unlock,
  Key,
  AlertCircle,
  Upload,
  FileCheck2,
  Settings,
} from 'lucide-react';
import {
  ClinicalUser,
  UserRole,
  UserStatus,
  ROLE_DEFINITIONS,
  INITIAL_USERS,
  UNIFIED_PERMISSIONS,
} from '../data/mockUsers';

interface UsersRolesPageProps {
  onNavigate?: (navId: any) => void;
  showToast?: (message: string) => void;
}

type TabType = 'users' | 'roles-permissions' | 'access-policy';

export const UsersRolesPage: React.FC<UsersRolesPageProps> = ({
  onNavigate,
  showToast: parentShowToast,
}) => {
  // Navigation tabs state
  const [activeTab, setActiveTab] = useState<TabType>('users');

  // Role selection state for left panel
  const [selectedRoleId, setSelectedRoleId] = useState<UserRole>('Neurologist');

  // Users data state
  const [users, setUsers] = useState<ClinicalUser[]>(INITIAL_USERS);

  // Search & Filter state
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | UserStatus>('all');

  // Pagination state (4 users per page strictly matching reference screenshot)
  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 4;

  // Active user menu dropdown ID
  const [activeMenuUserId, setActiveMenuUserId] = useState<string | null>(null);

  // Modals state
  const [isInviteModalOpen, setIsInviteModalOpen] = useState(false);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<ClinicalUser | null>(null);

  // New Invite Form state
  const [inviteName, setInviteName] = useState('');
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<UserRole>('Neurologist');
  const [inviteAccessLevel, setInviteAccessLevel] = useState<number>(4);
  const [inviteDept, setInviteDept] = useState('');
  const [inviteEmpId, setInviteEmpId] = useState('');
  const [inviteErrors, setInviteErrors] = useState<Record<string, string>>({});

  // Local toast fallback
  const showToast = (msg: string) => {
    if (parentShowToast) {
      parentShowToast(msg);
    }
  };

  // Counts for filters
  const counts = useMemo(() => {
    return {
      all: users.length,
      active: users.filter((u) => u.status === 'Active').length,
      invited: users.filter((u) => u.status === 'Invited').length,
      suspended: users.filter((u) => u.status === 'Suspended').length,
    };
  }, [users]);

  // Filtered users list
  const filteredUsers = useMemo(() => {
    return users.filter((user) => {
      const matchesSearch =
        searchQuery === '' ||
        user.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        user.email.toLowerCase().includes(searchQuery.toLowerCase()) ||
        user.employeeId.toLowerCase().includes(searchQuery.toLowerCase()) ||
        user.department.toLowerCase().includes(searchQuery.toLowerCase());

      const matchesStatus =
        statusFilter === 'all' || user.status === statusFilter;

      return matchesSearch && matchesStatus;
    });
  }, [users, searchQuery, statusFilter]);

  // Total pages
  const totalPages = Math.max(1, Math.ceil(filteredUsers.length / pageSize));

  // Paginated users
  const paginatedUsers = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filteredUsers.slice(start, start + pageSize);
  }, [filteredUsers, currentPage, pageSize]);

  // Handle invite user form validation & submit
  const handleInviteSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const errors: Record<string, string> = {};

    if (!inviteName.trim()) {
      errors.name = 'Full name is required';
    }
    if (!inviteEmail.trim() || !inviteEmail.includes('@')) {
      errors.email = 'Valid clinical email address is required';
    }

    if (Object.keys(errors).length > 0) {
      setInviteErrors(errors);
      return;
    }

    const initials = inviteName
      .trim()
      .split(' ')
      .filter(Boolean)
      .map((part) => part[0])
      .slice(0, 2)
      .join('')
      .toUpperCase();

    const newUser: ClinicalUser = {
      id: `USR-${Math.floor(130 + Math.random() * 900)}`,
      name: inviteName.trim(),
      email: inviteEmail.trim().toLowerCase(),
      initials,
      role: inviteRole,
      accessLevel: inviteAccessLevel,
      status: 'Invited',
      lastActive: 'Invitation Pending',
      department: inviteDept || 'Clinical Department',
      employeeId: inviteEmpId.trim() || `EMP-${Math.floor(2000 + Math.random() * 7000)}`,
    };

    setUsers([newUser, ...users]);
    setIsInviteModalOpen(false);
    setInviteName('');
    setInviteEmail('');
    setInviteEmpId('');
    setInviteErrors({});
    showToast(`Invitation sent to ${newUser.email} with ${newUser.role} privileges.`);
  };

  // Handle edit user submission
  const handleEditSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser) return;

    setUsers(users.map((u) => (u.id === editingUser.id ? editingUser : u)));
    setIsEditModalOpen(false);
    showToast(`Updated profile and permissions for ${editingUser.name}.`);
    setEditingUser(null);
  };

  // Toggle user suspension
  const handleToggleSuspend = (user: ClinicalUser) => {
    const nextStatus: UserStatus = user.status === 'Suspended' ? 'Active' : 'Suspended';
    setUsers(
      users.map((u) =>
        u.id === user.id
          ? {
              ...u,
              status: nextStatus,
              lastActive: nextStatus === 'Active' ? 'Just now' : u.lastActive,
            }
          : u
      )
    );
    setActiveMenuUserId(null);
    showToast(
      nextStatus === 'Suspended'
        ? `Account for ${user.name} has been suspended.`
        : `Account for ${user.name} reactivated.`
    );
  };

  // Helper for Role Icon
  const getRoleIcon = (role: UserRole, className: string = 'w-4 h-4') => {
    switch (role) {
      case 'Neurologist':
        return <Stethoscope className={className} />;
      case 'EEG Technologist':
        return <Activity className={className} />;
      case 'Administrator':
        return <Shield className={className} />;
    }
  };

  // Helper for Permission Icon
  const getPermissionIcon = (iconName: string, className: string = 'w-5 h-5 text-[#7890B3]') => {
    switch (iconName) {
      case 'user':
        return <User className={className} />;
      case 'layers':
        return <Layers className={className} />;
      case 'upload':
        return <Upload className={className} />;
      case 'activity':
        return <Activity className={className} />;
      case 'file-check':
        return <FileCheck2 className={className} />;
      case 'users':
        return <Users className={className} />;
      case 'settings':
        return <Settings className={className} />;
      default:
        return <Activity className={className} />;
    }
  };

  return (
    <div className="w-full flex flex-col min-w-0 bg-[#EAF2FC] min-h-[calc(100vh-76px)] select-none">
      {/* ────────────────────────────────────────────────────────────
          1. SLEEK, MODERN CLINICAL ACCESS-MANAGEMENT HERO BANNER
          Strict 3-Column Proportions (44% Left / 28% Centre / 28% Right)
          Zero Text Collisions · Single-Line "Users & Roles" Heading
          ──────────────────────────────────────────────────────────── */}
      {/* ────────────────────────────────────────────────────────────
          1. SLEEK, MODERN 2-COLUMN CLINICAL ENTERPRISE HERO BANNER
          Clean Two-Column Architecture (48% Left / 52% Right)
          Zero Standalone Illustrations · Pristine Typography & Feature Cards
          ──────────────────────────────────────────────────────────── */}
      <section
        className="w-full relative overflow-hidden text-white pt-11 pb-20 px-4 sm:px-6 lg:px-8"
        style={{
          background: `
            radial-gradient(ellipse at 82% 48%, rgba(36, 111, 194, 0.24), transparent 48%),
            linear-gradient(110deg, #102B55 0%, #12477F 52%, #153675 100%)
          `,
        }}
      >
        {/* Subtle, restrained technical background grid lines */}
        <div
          className="absolute inset-0 pointer-events-none opacity-[0.04]"
          style={{
            backgroundImage: `linear-gradient(to right, #FFFFFF 1px, transparent 1px), linear-gradient(to bottom, #FFFFFF 1px, transparent 1px)`,
            backgroundSize: '48px 48px',
          }}
        />

        {/* Subtle soft ambient light glow behind feature cards */}
        <div
          className="absolute top-1/2 -translate-y-1/2 right-[12%] w-[480px] h-[260px] pointer-events-none rounded-full opacity-25 blur-[100px]"
          style={{
            background: 'radial-gradient(circle, #246FC2 0%, #168BFA 55%, transparent 75%)',
          }}
        />

        {/* 2-Column Grid Layout: 48% Left / 52% Right with no wasted center space */}
        <div className="max-w-[1560px] mx-auto w-full grid grid-cols-1 xl:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)] items-center gap-8 xl:gap-14 relative z-10">
          {/* COLUMN 1: LEFT — TYPOGRAPHY & CLINICAL DESCRIPTION */}
          <div className="flex flex-col justify-center min-w-0">
            {/* Clean Eyebrow Badge */}
            <span className="text-[13.5px] sm:text-[15px] font-[700] tracking-[2px] text-[#91C5FF] uppercase mb-3.5 block">
              ADMINISTRATION
            </span>

            {/* Critical Heading Requirement: ONE LINE on desktop widths */}
            <h1 className="text-[36px] sm:text-[46px] xl:text-[54px] 2xl:text-[62px] font-[800] text-white tracking-[-1.5px] sm:tracking-[-2px] leading-[1.08] sm:whitespace-nowrap m-0">
              Users &amp; Roles
            </h1>

            {/* Description: Clean two-line layout at desktop width */}
            <p className="max-w-[540px] text-[16px] sm:text-[18px] leading-[1.55] text-[#D4E6FF] font-normal mt-4 mb-0">
              Manage clinical users, role access, and permissions with fine-grained control.
            </p>
          </div>

          {/* COLUMN 2: RIGHT — REFINED FEATURE CARDS */}
          <div className="flex flex-col gap-3.5 w-full min-w-0 xl:justify-self-end">
            {/* Feature 1: Role-Based Access */}
            <div className="flex items-center gap-4 sm:gap-[18px] min-h-[72px] sm:min-h-[76px] w-full min-w-0 px-4 sm:px-5.5 py-3.5 rounded-[20px] bg-[#08234B]/45 hover:bg-[#0C3266]/55 border border-[#8FBEFF]/20 shadow-[0_4px_16px_rgba(4,14,34,0.3)] backdrop-blur-md transition-all duration-150 box-border group">
              <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-full bg-[#1556A5] border border-[#2675E8]/60 text-white flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform shadow-xs">
                <Shield className="w-5.5 h-5.5 sm:w-6 sm:h-6 stroke-[2.2] text-white" />
              </div>
              <span className="text-[16px] sm:text-[18px] font-[650] text-white tracking-wide leading-snug">
                Role-Based Access
              </span>
            </div>

            {/* Feature 2: Granular Permissions */}
            <div className="flex items-center gap-4 sm:gap-[18px] min-h-[72px] sm:min-h-[76px] w-full min-w-0 px-4 sm:px-5.5 py-3.5 rounded-[20px] bg-[#08234B]/45 hover:bg-[#0C3266]/55 border border-[#8FBEFF]/20 shadow-[0_4px_16px_rgba(4,14,34,0.3)] backdrop-blur-md transition-all duration-150 box-border group">
              <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-full bg-[#1556A5] border border-[#2675E8]/60 text-white flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform shadow-xs">
                <Layers className="w-5.5 h-5.5 sm:w-6 sm:h-6 stroke-[2.2] text-white" />
              </div>
              <span className="text-[16px] sm:text-[18px] font-[650] text-white tracking-wide leading-snug">
                Granular Permissions
              </span>
            </div>

            {/* Feature 3: Clinical Workflow Control */}
            <div className="flex items-center gap-4 sm:gap-[18px] min-h-[72px] sm:min-h-[76px] w-full min-w-0 px-4 sm:px-5.5 py-3.5 rounded-[20px] bg-[#08234B]/45 hover:bg-[#0C3266]/55 border border-[#8FBEFF]/20 shadow-[0_4px_16px_rgba(4,14,34,0.3)] backdrop-blur-md transition-all duration-150 box-border group">
              <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-full bg-[#1556A5] border border-[#2675E8]/60 text-white flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform shadow-xs">
                <Users className="w-5.5 h-5.5 sm:w-6 sm:h-6 stroke-[2.2] text-white" />
              </div>
              <span className="text-[16px] sm:text-[18px] font-[650] text-white tracking-wide leading-snug">
                Clinical Workflow Control
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* ────────────────────────────────────────────────────────────
          2. WORKSPACE CURVED TRANSITION & TAB NAVIGATION
          ──────────────────────────────────────────────────────────── */}
      <div className="relative -mt-9 z-20 w-full">
        <div className="w-full bg-[#EAF2FC] rounded-t-[36px] sm:rounded-t-[44px] pt-4 pb-6 flex items-center justify-center px-3 sm:px-4">
          <div className="h-[58px] sm:h-[66px] p-1.5 sm:p-2 bg-white rounded-full border border-[#D6E5F8] shadow-[0_4px_20px_rgba(28,78,145,0.08)] inline-flex items-center gap-1 sm:gap-1.5 max-w-full overflow-x-auto no-scrollbar">
            {/* Tab 1: Users */}
            <button
              type="button"
              onClick={() => setActiveTab('users')}
              className={`h-[44px] sm:h-[50px] px-4 sm:px-7 rounded-full flex items-center gap-2 text-[13px] sm:text-[15px] font-[700] transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                activeTab === 'users'
                  ? 'bg-[#0878F5] text-white shadow-[0_3px_12px_rgba(8,120,245,0.32)]'
                  : 'text-[#10264D] hover:bg-[#F2F7FE]'
              }`}
            >
              <User className="w-4 h-4 sm:w-4.5 sm:h-4.5 stroke-[2.4]" />
              <span>Users</span>
            </button>

            {/* Separator 1 */}
            <div className="w-[1px] h-5 sm:h-6 bg-[#DCE8F6] shrink-0 self-center" />

            {/* Tab 2: Roles & Permissions */}
            <button
              type="button"
              onClick={() => setActiveTab('roles-permissions')}
              className={`h-[44px] sm:h-[50px] px-4 sm:px-7 rounded-full flex items-center gap-2 text-[13px] sm:text-[15px] font-[700] transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                activeTab === 'roles-permissions'
                  ? 'bg-[#0878F5] text-white shadow-[0_3px_12px_rgba(8,120,245,0.32)]'
                  : 'text-[#10264D] hover:bg-[#F2F7FE]'
              }`}
            >
              <Layers className="w-4 h-4 sm:w-4.5 sm:h-4.5 stroke-[2.4]" />
              <span>Roles &amp; Permissions</span>
            </button>

            {/* Separator 2 */}
            <div className="w-[1px] h-5 sm:h-6 bg-[#DCE8F6] shrink-0 self-center" />

            {/* Tab 3: Access Policy */}
            <button
              type="button"
              onClick={() => setActiveTab('access-policy')}
              className={`h-[44px] sm:h-[50px] px-4 sm:px-7 rounded-full flex items-center gap-2 text-[13px] sm:text-[15px] font-[700] transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                activeTab === 'access-policy'
                  ? 'bg-[#0878F5] text-white shadow-[0_3px_12px_rgba(8,120,245,0.32)]'
                  : 'text-[#10264D] hover:bg-[#F2F7FE]'
              }`}
            >
              <ShieldCheck className="w-4 h-4 sm:w-4.5 sm:h-4.5 stroke-[2.4]" />
              <span>Access Policy</span>
            </button>
          </div>
        </div>
      </div>

      {/* ────────────────────────────────────────────────────────────
          3. MAIN ADMINISTRATION WORKSPACE CONTENT
          ──────────────────────────────────────────────────────────── */}
      <div className="w-full px-4 sm:px-6 lg:px-8 pb-12 flex-1 flex flex-col">
        <div className="max-w-[1560px] mx-auto w-full flex-1 flex flex-col space-y-6">
        {/* TAB 1: USERS */}
        {activeTab === 'users' && (
          <div className="space-y-6 animate-in fade-in duration-150 flex flex-col flex-1">
            {/* TWO-COLUMN PAGE GRID: Roles Overview & User Management */}
            <div className="grid grid-cols-1 xl:grid-cols-[340px_minmax(0,1fr)] gap-6 items-stretch w-full min-w-0">
              {/* ══════════════════════════════════════════════════════════
                  LEFT PANEL: ROLES OVERVIEW
                  ══════════════════════════════════════════════════════════ */}
              <div className="w-full h-full min-w-0 bg-white rounded-[24px] border border-[#D6E5F8] p-5 sm:p-6 shadow-[0_4px_16px_rgba(28,78,145,0.06)] flex flex-col justify-between">
                <div className="space-y-4">
                  {/* Panel Title */}
                  <h2 className="text-[21px] sm:text-[23px] font-[750] text-[#10234B] tracking-tight leading-tight">
                    Roles Overview
                  </h2>

                  {/* Three Role Cards */}
                  <div className="space-y-3 pt-0.5">
                    {ROLE_DEFINITIONS.map((role) => {
                      const isSelected = selectedRoleId === role.id;
                      return (
                        <div
                          key={role.id}
                          onClick={() => {
                            setSelectedRoleId(role.id);
                            showToast(`Focused role view: ${role.title}`);
                          }}
                          className={`w-full p-4 rounded-[18px] transition-all cursor-pointer select-none border flex flex-col gap-2.5 ${
                            isSelected
                              ? 'bg-[#F0F6FF] border-[#2185FF] ring-1 ring-[#2185FF]/20 shadow-xs'
                              : 'bg-white border-[#DCE7F6] hover:bg-[#F8FBFE]'
                          }`}
                        >
                          {/* Row 1: Icon (44px) + Role Title + Category Badge & Chevron */}
                          <div className="flex items-center justify-between gap-2 w-full min-w-0">
                            <div className="flex items-center gap-3 min-w-0 flex-1">
                              <div
                                className={`w-11 h-11 rounded-full flex items-center justify-center shrink-0 ${
                                  role.id === 'Neurologist'
                                    ? 'bg-[#E0EEFF] text-[#1674E8]'
                                    : role.id === 'EEG Technologist'
                                    ? 'bg-[#E0F6EC] text-[#12A66A]'
                                    : 'bg-[#F0EAFE] text-[#8B5CF6]'
                                }`}
                              >
                                {getRoleIcon(role.id, 'w-5 h-5')}
                              </div>

                              <span className="text-[15.5px] font-[750] text-[#10234B] leading-tight">
                                {role.title}
                              </span>
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0">
                              <span
                                className="px-2.5 py-0.5 rounded-full text-[11.5px] font-[750] tracking-wide shrink-0"
                                style={{
                                  backgroundColor: role.categoryBg,
                                  color: role.categoryColor,
                                }}
                              >
                                {role.category}
                              </span>
                              {isSelected && (
                                <ChevronRight className="w-4 h-4 text-[#1E65D1] shrink-0" />
                              )}
                            </div>
                          </div>

                          {/* Row 2: Full-width Role Description */}
                          <p className="w-full text-[12.5px] text-[#5B7598] font-normal leading-[1.45] m-0">
                            {role.description}
                          </p>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Subtle Info Footer */}
                <div className="pt-4 mt-5 border-t border-[#EAF1F8] flex items-center justify-between text-[12.5px] text-[#607B9F]">
                  <span>Active Roles: 3 configured</span>
                  <button
                    type="button"
                    onClick={() => setActiveTab('roles-permissions')}
                    className="text-[#0878F5] font-semibold hover:underline cursor-pointer"
                  >
                    Configure rules →
                  </button>
                </div>
              </div>

              {/* ══════════════════════════════════════════════════════════
                  RIGHT PANEL: USER MANAGEMENT
                  ══════════════════════════════════════════════════════════ */}
              <div className="w-full h-full min-w-0 bg-white rounded-[24px] border border-[#D6E5F8] p-5 sm:p-6 shadow-[0_4px_16px_rgba(28,78,145,0.06)] flex flex-col justify-between">
                <div className="w-full min-w-0 space-y-4">
                  {/* Top Row: User Management Heading & Invite User Button */}
                  <div className="flex flex-wrap items-center justify-between gap-3 w-full min-w-0 pb-0.5">
                    <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1 min-w-0">
                      <h2 className="text-[21px] sm:text-[23px] font-[750] text-[#10234B] tracking-tight leading-none whitespace-nowrap">
                        User Management
                      </h2>
                      <span className="text-[13px] text-[#607B9F] font-medium shrink-0">
                        <strong className="text-[#0878F5] font-[750]">{counts.all}</strong> Total Users
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => setIsInviteModalOpen(true)}
                      className="h-[38px] px-5 rounded-full bg-[#0878F5] hover:bg-[#1262C7] active:scale-[0.98] text-white text-[13px] font-[700] inline-flex items-center justify-center gap-2 shadow-[0_3px_12px_rgba(8,120,245,0.25)] transition-all cursor-pointer shrink-0 ml-auto sm:ml-0"
                    >
                      <Plus className="w-4 h-4 stroke-[2.8]" />
                      <span>Invite User</span>
                    </button>
                  </div>

                  {/* Second Row: Responsive Search & Filters Toolbar */}
                  <div className="flex flex-wrap items-center justify-between gap-3 w-full min-w-0">
                    {/* Search Input: Pill Shaped */}
                    <div className="relative flex-1 min-w-[240px] max-w-[380px]">
                      <Search className="w-4 h-4 text-[#7890AE] absolute left-3.5 top-2.5 pointer-events-none" />
                      <input
                        type="text"
                        value={searchQuery}
                        onChange={(e) => {
                          setSearchQuery(e.target.value);
                          setCurrentPage(1);
                        }}
                        placeholder="Search by name, email, or employee ID..."
                        className="w-full h-[38px] pl-10 pr-8 bg-[#F4F8FE] border border-[#D8E6F8] rounded-full text-[13px] text-[#10234B] placeholder-[#7890AE] focus:outline-none focus:border-[#0878F5] focus:bg-white transition-colors"
                      />
                      {searchQuery && (
                        <button
                          type="button"
                          onClick={() => setSearchQuery('')}
                          className="absolute right-3 top-2.5 text-[#7890AE] hover:text-[#10234B]"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>

                    {/* Filter Pills */}
                    <div className="flex items-center flex-wrap gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setStatusFilter('all');
                          setCurrentPage(1);
                        }}
                        className={`h-[34px] px-4 rounded-full text-[12.5px] font-[700] transition-colors cursor-pointer shrink-0 whitespace-nowrap ${
                          statusFilter === 'all'
                            ? 'bg-[#0878F5] text-white shadow-xs'
                            : 'bg-white border border-[#DCE7F6] text-[#10234B] hover:bg-[#F4F8FE]'
                        }`}
                      >
                        All ({counts.all})
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setStatusFilter('Active');
                          setCurrentPage(1);
                        }}
                        className={`h-[34px] px-3.5 rounded-full text-[12.5px] font-[650] flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 whitespace-nowrap ${
                          statusFilter === 'Active'
                            ? 'bg-[#12A66A] text-white shadow-xs'
                            : 'bg-white border border-[#DCE7F6] text-[#10234B] hover:bg-[#F4F8FE]'
                        }`}
                      >
                        <span className={`w-2 h-2 rounded-full ${statusFilter === 'Active' ? 'bg-white' : 'bg-[#12A66A]'}`} />
                        <span>Active ({counts.active})</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setStatusFilter('Invited');
                          setCurrentPage(1);
                        }}
                        className={`h-[34px] px-3.5 rounded-full text-[12.5px] font-[650] flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 whitespace-nowrap ${
                          statusFilter === 'Invited'
                            ? 'bg-[#F59E0B] text-white shadow-xs'
                            : 'bg-white border border-[#DCE7F6] text-[#10234B] hover:bg-[#F4F8FE]'
                        }`}
                      >
                        <span className={`w-2 h-2 rounded-full ${statusFilter === 'Invited' ? 'bg-white' : 'bg-[#F59E0B]'}`} />
                        <span>Invited ({counts.invited})</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setStatusFilter('Suspended');
                          setCurrentPage(1);
                        }}
                        className={`h-[34px] px-3.5 rounded-full text-[12.5px] font-[650] flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 whitespace-nowrap ${
                          statusFilter === 'Suspended'
                            ? 'bg-[#8B5CF6] text-white shadow-xs'
                            : 'bg-white border border-[#DCE7F6] text-[#10234B] hover:bg-[#F4F8FE]'
                        }`}
                      >
                        <span className={`w-2 h-2 rounded-full ${statusFilter === 'Suspended' ? 'bg-white' : 'bg-[#8B5CF6]'}`} />
                        <span>Suspended ({counts.suspended})</span>
                      </button>
                    </div>
                  </div>

                  {/* Six-Column User Management Table */}
                  <div className="w-full min-w-0 overflow-x-auto rounded-[16px] border border-[#EAF1F8] bg-white">
                    <table className="w-full min-w-[680px] border-collapse text-left">
                      <thead>
                        <tr className="bg-[#F8FBFE] border-b border-[#EAF1F8] text-[11px] font-[750] tracking-[0.4px] text-[#536F9B] uppercase">
                          <th className="py-3 px-3.5 text-left font-bold w-[25%]">USER</th>
                          <th className="py-3 px-3.5 text-left font-bold w-[20%]">ROLE</th>
                          <th className="py-3 px-2 text-center font-bold w-[13%]">ACCESS LEVEL</th>
                          <th className="py-3 px-2 text-center font-bold w-[13%]">STATUS</th>
                          <th className="py-3 px-3 text-left font-bold w-[18%]">LAST ACTIVE</th>
                          <th className="py-3 px-2 text-center font-bold w-[11%]">ACTIONS</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#EAF1F8]">
                        {paginatedUsers.map((user) => (
                          <tr
                            key={user.id}
                            className="hover:bg-[#F8FBFE] transition-colors group"
                          >
                            <td className="py-3 px-3.5 align-middle">
                              <div className="flex items-center gap-3 min-w-0">
                                <div className="w-9 h-9 rounded-full bg-[#DDEBFC] text-[#0878F5] font-[750] text-[13px] flex items-center justify-center shrink-0">
                                  {user.initials}
                                </div>
                                <div className="min-w-0 flex-1">
                                  <span
                                    className="text-[13.5px] font-[700] text-[#10234B] block leading-tight whitespace-nowrap"
                                    title={user.name}
                                  >
                                    {user.name}
                                  </span>
                                  <span
                                    className="text-[11.5px] text-[#607B9F] block leading-tight truncate mt-0.5"
                                    title={user.email}
                                  >
                                    {user.email}
                                  </span>
                                </div>
                              </div>
                            </td>

                            <td className="py-3 px-3.5 align-middle">
                              <div className="flex items-center gap-2 min-w-0" title={user.role}>
                                <div
                                  className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 ${
                                    user.role === 'Neurologist'
                                      ? 'text-[#0878F5]'
                                      : user.role === 'EEG Technologist'
                                      ? 'text-[#12A66A]'
                                      : 'text-[#8B5CF6]'
                                  }`}
                                >
                                  {getRoleIcon(user.role, 'w-4 h-4')}
                                </div>
                                <span className="text-[13px] font-[650] text-[#10234B] whitespace-nowrap">
                                  {user.role}
                                </span>
                              </div>
                            </td>

                            <td className="py-3 px-2 text-center align-middle">
                              <div
                                className="flex items-center justify-center gap-1.5"
                                title={`Level ${user.accessLevel} of 5`}
                              >
                                {[1, 2, 3, 4, 5].map((dot) => (
                                  <span
                                    key={dot}
                                    className={`w-2 h-2 rounded-full transition-colors ${
                                      dot <= user.accessLevel
                                        ? 'bg-[#0878F5]'
                                        : 'bg-[#CBDDF5]'
                                    }`}
                                  />
                                ))}
                              </div>
                            </td>

                            <td className="py-3 px-2 text-center align-middle">
                              <span
                                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[12px] font-[700] whitespace-nowrap ${
                                  user.status === 'Active'
                                    ? 'bg-[#E0F6EC] text-[#12A66A]'
                                    : user.status === 'Invited'
                                    ? 'bg-[#FEF3C7] text-[#D97706]'
                                    : 'bg-[#F3E8FF] text-[#8B5CF6]'
                                }`}
                              >
                                <span
                                  className={`w-1.5 h-1.5 rounded-full ${
                                    user.status === 'Active'
                                      ? 'bg-[#12A66A]'
                                      : user.status === 'Invited'
                                      ? 'bg-[#F59E0B]'
                                      : 'bg-[#8B5CF6]'
                                  }`}
                                />
                                <span>{user.status}</span>
                              </span>
                            </td>

                            <td
                              className="py-3 px-3 text-left align-middle text-[12.5px] text-[#607B9F] font-medium tabular-nums whitespace-nowrap"
                              title={user.lastActive}
                            >
                              {user.lastActive}
                            </td>

                            <td className="py-3 px-2 text-center align-middle relative">
                              <div className="inline-flex items-center justify-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingUser({ ...user });
                                    setIsEditModalOpen(true);
                                  }}
                                  className="p-1.5 rounded-lg text-[#607B9F] hover:text-[#0878F5] hover:bg-[#EEF5FE] transition-colors cursor-pointer"
                                  title="Edit user"
                                >
                                  <Pencil className="w-4 h-4" />
                                </button>

                                <div className="relative">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setActiveMenuUserId(
                                        activeMenuUserId === user.id ? null : user.id
                                      )
                                    }
                                    className="p-1.5 rounded-lg text-[#607B9F] hover:text-[#10234B] hover:bg-[#EEF5FE] transition-colors cursor-pointer"
                                    title="More actions"
                                  >
                                    <MoreVertical className="w-4 h-4" />
                                  </button>

                                  {activeMenuUserId === user.id && (
                                    <div className="absolute right-0 top-8 z-30 w-44 bg-white border border-[#DCE8F8] rounded-[12px] shadow-xl p-1.5 space-y-1 text-left animate-in fade-in duration-100">
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setEditingUser({ ...user });
                                          setIsEditModalOpen(true);
                                          setActiveMenuUserId(null);
                                        }}
                                        className="w-full px-2.5 py-1.5 text-[12px] font-medium text-[#10234B] hover:bg-[#F2F7FE] rounded-md flex items-center gap-2 cursor-pointer"
                                      >
                                        <Pencil className="w-3.5 h-3.5 text-[#0878F5]" />
                                        <span>Edit Permissions</span>
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => handleToggleSuspend(user)}
                                        className="w-full px-2.5 py-1.5 text-[12px] font-medium text-[#10234B] hover:bg-[#F2F7FE] rounded-md flex items-center gap-2 cursor-pointer"
                                      >
                                        {user.status === 'Suspended' ? (
                                          <>
                                            <Unlock className="w-3.5 h-3.5 text-[#12A66A]" />
                                            <span>Reactivate User</span>
                                          </>
                                        ) : (
                                          <>
                                            <Lock className="w-3.5 h-3.5 text-[#F59E0B]" />
                                            <span>Suspend User</span>
                                          </>
                                        )}
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setActiveMenuUserId(null);
                                          showToast(`Password reset link sent to ${user.email}`);
                                        }}
                                        className="w-full px-2.5 py-1.5 text-[12px] font-medium text-[#10234B] hover:bg-[#F2F7FE] rounded-md flex items-center gap-2 cursor-pointer"
                                      >
                                        <Key className="w-3.5 h-3.5 text-[#607B9F]" />
                                        <span>Reset Password</span>
                                      </button>
                                    </div>
                                  )}
                                </div>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Pagination */}
                <div className="pt-4 mt-4 border-t border-[#EAF1F8] flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-[12.5px] text-[#607B9F]">
                  <span>
                    Showing {Math.min(1 + (currentPage - 1) * pageSize, filteredUsers.length)}–
                    {Math.min(currentPage * pageSize, filteredUsers.length)} of {filteredUsers.length} users
                  </span>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={currentPage === 1}
                      onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                      className="w-8 h-8 rounded-lg flex items-center justify-center text-[#607B9F] hover:bg-[#EDF4FC] hover:text-[#10234B] disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
                      title="Previous page"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>

                    {Array.from({ length: Math.min(5, totalPages) }).map((_, idx) => {
                      const pageNum = idx + 1;
                      const isActive = currentPage === pageNum;
                      return (
                        <button
                          key={pageNum}
                          type="button"
                          onClick={() => setCurrentPage(pageNum)}
                          className={`w-8 h-8 rounded-lg text-xs font-[700] flex items-center justify-center transition-colors cursor-pointer ${
                            isActive
                              ? 'bg-[#0878F5] text-white shadow-xs'
                              : 'bg-white border border-[#DCE7F6] text-[#536A8A] hover:bg-[#EDF4FC] hover:text-[#10234B]'
                          }`}
                        >
                          {pageNum}
                        </button>
                      );
                    })}

                    <button
                      type="button"
                      disabled={currentPage >= totalPages}
                      onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                      className="w-8 h-8 rounded-lg flex items-center justify-center text-[#607B9F] hover:bg-[#EDF4FC] hover:text-[#10234B] disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
                      title="Next page"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {/* ══════════════════════════════════════════════════════════
                BOTTOM SECTION: SINGLE UNIFIED ROLE PERMISSION MATRIX
                Complete Restructuring: 1 Coherent Full-Width Table
                Zero Duplicate Headers · Zero Horizontal Scrollbars
                Consistent Column Sizing · Centred Status Indicators
                ══════════════════════════════════════════════════════════ */}
            <div className="w-full min-w-0 bg-white rounded-[24px] border border-[#D6E5F8] p-5 sm:p-7 shadow-[0_8px_24px_rgba(25,66,120,0.045)] box-border">
              {/* Card Header: Icon Container (54px) + Title + Subtitle */}
              <div className="flex items-center gap-4 mb-5 sm:mb-7">
                <div className="w-13 h-13 sm:w-14 sm:h-14 rounded-2xl bg-[#EAF3FF] text-[#2675E8] flex items-center justify-center shrink-0 border border-[#D6E5F8] shadow-xs">
                  <Layers className="w-6.5 h-6.5 stroke-[2.2]" />
                </div>
                <div>
                  <h3 className="text-[24px] sm:text-[26px] font-[750] text-[#102B55] tracking-tight leading-snug m-0">
                    Role Permission Matrix
                  </h3>
                  <p className="text-[14.5px] sm:text-[15.5px] text-[#59779F] mt-1 leading-normal m-0">
                    Compare access rights across application roles.
                  </p>
                </div>
              </div>

              {/* Single Unified Permission Matrix Table */}
              <div className="w-full min-w-0 overflow-x-auto rounded-[16px] border border-[#E5EDF8] bg-white">
                <table className="w-full table-fixed min-w-[720px] text-left border-collapse">
                  <colgroup>
                    <col style={{ width: '42%' }} />
                    <col style={{ width: '19.33%' }} />
                    <col style={{ width: '19.33%' }} />
                    <col style={{ width: '19.33%' }} />
                  </colgroup>
                  <thead>
                    <tr className="bg-[#F5F8FD] border-b border-[#E5EDF8]">
                      {/* Column 1: PERMISSION */}
                      <th className="py-4 pl-6 pr-4 text-[12px] font-[750] text-[#59779F] uppercase tracking-[0.8px]">
                        PERMISSION
                      </th>

                      {/* Column 2: NEUROLOGIST */}
                      <th className="py-3 px-3 text-center">
                        <span className="inline-flex items-center justify-center gap-1.5 px-3 py-1 rounded-full bg-[#EBF4FE] text-[#1677F2] text-[12px] font-[750] border border-[#D0E3FB] whitespace-nowrap shadow-2xs">
                          <Stethoscope className="w-3.5 h-3.5 stroke-[2.4]" />
                          <span>Neurologist</span>
                        </span>
                      </th>

                      {/* Column 3: EEG TECHNOLOGIST */}
                      <th className="py-3 px-3 text-center">
                        <span className="inline-flex items-center justify-center gap-1.5 px-3 py-1 rounded-full bg-[#E0F6EC] text-[#0FA873] text-[12px] font-[750] border border-[#C6EFE0] whitespace-nowrap shadow-2xs">
                          <Activity className="w-3.5 h-3.5 stroke-[2.4]" />
                          <span>EEG Technologist</span>
                        </span>
                      </th>

                      {/* Column 4: ADMINISTRATOR */}
                      <th className="py-3 px-3 text-center">
                        <span className="inline-flex items-center justify-center gap-1.5 px-3 py-1 rounded-full bg-[#F0EAFE] text-[#8860D0] text-[12px] font-[750] border border-[#E1D4FA] whitespace-nowrap shadow-2xs">
                          <Shield className="w-3.5 h-3.5 stroke-[2.4]" />
                          <span>Administrator</span>
                        </span>
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E5EDF8] text-[14px]">
                    {UNIFIED_PERMISSIONS.map((item) => (
                      <tr
                        key={item.id}
                        className="hover:bg-[#F8FBFE] transition-colors group h-[66px]"
                      >
                        {/* 1. Permission Label with Icon */}
                        <td className="py-4 pl-6 pr-4 align-middle text-[#102B55]">
                          <div className="flex items-center gap-3.5 min-w-0">
                            <span className="text-[#7890B3] group-hover:text-[#2675E8] transition-colors shrink-0">
                              {getPermissionIcon(item.iconName, 'w-5 h-5')}
                            </span>
                            <span className="font-[550] text-[15.5px] sm:text-[16px] text-[#102B55] leading-normal truncate" title={item.name}>
                              {item.name}
                            </span>
                          </div>
                        </td>

                        {/* 2. Neurologist Access Indicator */}
                        <td className="py-4 px-3 text-center align-middle">
                          {item.neurologist === 'allowed' ? (
                            <span
                              className="inline-flex w-[30px] h-[30px] rounded-full bg-[#10A66A] text-white items-center justify-center mx-auto shadow-xs"
                              title="Authorized capability"
                            >
                              <Check className="w-4 h-4 stroke-[3]" />
                            </span>
                          ) : item.neurologist === 'restricted' ? (
                            <span
                              className="inline-flex w-[30px] h-[30px] rounded-full bg-[#F59E0B] text-white items-center justify-center mx-auto shadow-xs"
                              title="Conditional access"
                            >
                              <Minus className="w-4 h-4 stroke-[3]" />
                            </span>
                          ) : (
                            <span className="text-[#91A7C5] font-bold text-[18px] select-none leading-none">—</span>
                          )}
                        </td>

                        {/* 3. EEG Technologist Access Indicator */}
                        <td className="py-4 px-3 text-center align-middle">
                          {item.technologist === 'allowed' ? (
                            <span
                              className="inline-flex w-[30px] h-[30px] rounded-full bg-[#10A66A] text-white items-center justify-center mx-auto shadow-xs"
                              title="Authorized capability"
                            >
                              <Check className="w-4 h-4 stroke-[3]" />
                            </span>
                          ) : item.technologist === 'restricted' ? (
                            <span
                              className="inline-flex w-[30px] h-[30px] rounded-full bg-[#F59E0B] text-white items-center justify-center mx-auto shadow-xs"
                              title="Conditional access"
                            >
                              <Minus className="w-4 h-4 stroke-[3]" />
                            </span>
                          ) : (
                            <span className="text-[#91A7C5] font-bold text-[18px] select-none leading-none">—</span>
                          )}
                        </td>

                        {/* 4. Administrator Access Indicator */}
                        <td className="py-4 px-3 text-center align-middle">
                          {item.administrator === 'allowed' ? (
                            <span
                              className="inline-flex w-[30px] h-[30px] rounded-full bg-[#10A66A] text-white items-center justify-center mx-auto shadow-xs"
                              title="Authorized capability"
                            >
                              <Check className="w-4 h-4 stroke-[3]" />
                            </span>
                          ) : item.administrator === 'restricted' ? (
                            <span
                              className="inline-flex w-[30px] h-[30px] rounded-full bg-[#F59E0B] text-white items-center justify-center mx-auto shadow-xs"
                              title="Conditional access"
                            >
                              <Minus className="w-4 h-4 stroke-[3]" />
                            </span>
                          ) : (
                            <span className="text-[#91A7C5] font-bold text-[18px] select-none leading-none">—</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: ROLES & PERMISSIONS DETAILED CONFIGURATION */}
        {activeTab === 'roles-permissions' && (
          <div className="bg-white rounded-[24px] border border-[#D6E5F8] p-6 shadow-sm space-y-6 animate-in fade-in duration-150">
            <div>
              <h2 className="text-[20px] font-[750] text-[#10234B]">
                Role Governance &amp; Security Thresholds
              </h2>
              <p className="text-[13.5px] text-[#536F9B] mt-1">
                Configure role assignment policies, multi-signer clinical sign-off rules, and audit logging scopes.
              </p>
            </div>

            <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">
              {ROLE_DEFINITIONS.map((r) => (
                <div
                  key={r.id}
                  className="p-5 rounded-[18px] border border-[#D8E6F8] bg-[#F8FBFE] flex flex-col justify-between"
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-[16px] font-bold text-[#10234B]">{r.title}</span>
                      <span
                        className="px-2.5 py-0.5 rounded-full text-[11px] font-bold"
                        style={{ backgroundColor: r.categoryBg, color: r.categoryColor }}
                      >
                        {r.category}
                      </span>
                    </div>
                    <p className="text-[12.5px] text-[#607B9F]">{r.description}</p>
                    <div className="pt-2 text-[12px] text-[#2C4A70] space-y-1">
                      <div>Assigned Clinicians: <strong>{r.userCount} users</strong></div>
                      <div>Required MFA: <strong>Enforced (Hardware/OTP)</strong></div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => showToast(`Opening policy editor for ${r.title} role`)}
                    className="mt-4 w-full py-2 bg-white border border-[#D6E5F8] text-[#0878F5] text-[12.5px] font-bold rounded-xl hover:bg-[#F0F6FE] transition-colors"
                  >
                    Edit Role Policies
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* TAB 3: ACCESS POLICY CONFIGURATION */}
        {activeTab === 'access-policy' && (
          <div className="bg-white rounded-[24px] border border-[#D6E5F8] p-6 shadow-sm space-y-6 animate-in fade-in duration-150">
            <div>
              <h2 className="text-[20px] font-[750] text-[#10234B]">
                Enterprise Access Policy &amp; Compliance Enforcements
              </h2>
              <p className="text-[13.5px] text-[#536F9B] mt-1">
                Hospital network identity federation, session lifetime limits, and emergency break-glass protocols.
              </p>
            </div>

            <div className="space-y-4">
              <div className="p-4 rounded-[16px] border border-[#D8E6F8] bg-[#F8FBFE] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="min-w-0">
                  <h4 className="text-[14.5px] font-bold text-[#10234B]">
                    Break-Glass Emergency Protocol
                  </h4>
                  <p className="text-[12.5px] text-[#607B9F] mt-0.5">
                    Allows on-call attending neurologists to override access blocks during critical status epilepticus incidents.
                  </p>
                </div>
                <span className="px-3 py-1 bg-[#E0F6EC] text-[#12A66A] text-[12px] font-bold rounded-full shrink-0 self-start sm:self-auto whitespace-nowrap">
                  Enabled &amp; Audited
                </span>
              </div>

              <div className="p-4 rounded-[16px] border border-[#D8E6F8] bg-[#F8FBFE] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="min-w-0">
                  <h4 className="text-[14.5px] font-bold text-[#10234B]">
                    Session Idle Inactivity Timeout
                  </h4>
                  <p className="text-[12.5px] text-[#607B9F] mt-0.5">
                    Automatically logs out unattended clinical workstations after 15 minutes of inactivity.
                  </p>
                </div>
                <span className="text-[13px] font-bold text-[#10234B] shrink-0 self-start sm:self-auto whitespace-nowrap">15 Minutes (HIPAA Level 3)</span>
              </div>

              <div className="p-4 rounded-[16px] border border-[#D8E6F8] bg-[#F8FBFE] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="min-w-0">
                  <h4 className="text-[14.5px] font-bold text-[#10234B]">
                    Strict Role-Based Multi-Signer Requirement
                  </h4>
                  <p className="text-[12.5px] text-[#607B9F] mt-0.5">
                    Surgical resection reports must receive counter-signature from a board-certified Neurologist.
                  </p>
                </div>
                <span className="px-3 py-1 bg-[#E0F6EC] text-[#12A66A] text-[12px] font-bold rounded-full shrink-0 self-start sm:self-auto whitespace-nowrap">
                  Active Rule
                </span>
              </div>
            </div>
          </div>
        )}
        </div>
      </div>

      {/* ────────────────────────────────────────────────────────────
          4. INVITE USER MODAL DIALOG
          ──────────────────────────────────────────────────────────── */}
      {isInviteModalOpen && (
        <div className="fixed inset-0 z-50 bg-[#071F43]/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-[24px] border border-[#D6E5F8] shadow-2xl w-full max-w-lg p-6 animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between pb-4 border-b border-[#EAF1F8]">
              <div>
                <h3 className="text-[19px] font-[750] text-[#10234B]">
                  Invite Clinical User
                </h3>
                <p className="text-[12.5px] text-[#607B9F] mt-0.5">
                  Grant system access and assign role-based authorization tiers.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsInviteModalOpen(false)}
                className="p-1.5 text-[#7890AE] hover:text-[#10234B] rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleInviteSubmit} className="space-y-4 pt-4">
              <div>
                <label className="block text-[12px] font-bold text-[#10234B] uppercase tracking-wider mb-1">
                  Full Name *
                </label>
                <input
                  type="text"
                  value={inviteName}
                  onChange={(e) => setInviteName(e.target.value)}
                  placeholder="e.g. Dr. Priya Sharma"
                  className="w-full h-[40px] px-3.5 bg-[#F4F8FE] border border-[#D8E6F8] rounded-[10px] text-[13.5px] text-[#10234B] focus:outline-none focus:border-[#0878F5]"
                />
                {inviteErrors.name && (
                  <p className="text-[11.5px] text-red-500 mt-1 flex items-center gap-1">
                    <AlertCircle className="w-3.5 h-3.5" />
                    <span>{inviteErrors.name}</span>
                  </p>
                )}
              </div>

              <div>
                <label className="block text-[12px] font-bold text-[#10234B] uppercase tracking-wider mb-1">
                  Clinical Email Address *
                </label>
                <input
                  type="email"
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  placeholder="e.g. priya.s@neurovision.in"
                  className="w-full h-[40px] px-3.5 bg-[#F4F8FE] border border-[#D8E6F8] rounded-[10px] text-[13.5px] text-[#10234B] focus:outline-none focus:border-[#0878F5]"
                />
                {inviteErrors.email && (
                  <p className="text-[11.5px] text-red-500 mt-1 flex items-center gap-1">
                    <AlertCircle className="w-3.5 h-3.5" />
                    <span>{inviteErrors.email}</span>
                  </p>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[12px] font-bold text-[#10234B] uppercase tracking-wider mb-1">
                    Role Category
                  </label>
                  <select
                    value={inviteRole}
                    onChange={(e) => setInviteRole(e.target.value as UserRole)}
                    className="w-full h-[40px] px-3 bg-[#F4F8FE] border border-[#D8E6F8] rounded-[10px] text-[13px] text-[#10234B] focus:outline-none focus:border-[#0878F5]"
                  >
                    <option value="Neurologist">Neurologist</option>
                    <option value="EEG Technologist">EEG Technologist</option>
                    <option value="Administrator">Administrator</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[12px] font-bold text-[#10234B] uppercase tracking-wider mb-1">
                    Access Level (1-5)
                  </label>
                  <div className="flex items-center gap-2 h-[40px] px-3 bg-[#F4F8FE] border border-[#D8E6F8] rounded-[10px]">
                    {[1, 2, 3, 4, 5].map((lvl) => (
                      <button
                        key={lvl}
                        type="button"
                        onClick={() => setInviteAccessLevel(lvl)}
                        className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold cursor-pointer transition-colors ${
                          lvl <= inviteAccessLevel
                            ? 'bg-[#0878F5] text-white'
                            : 'bg-[#D2E2F6] text-[#607B9F]'
                        }`}
                      >
                        {lvl}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-[12px] font-bold text-[#10234B] uppercase tracking-wider mb-1">
                  Department / Unit
                </label>
                <input
                  type="text"
                  value={inviteDept}
                  onChange={(e) => setInviteDept(e.target.value)}
                  placeholder="e.g. Epilepsy Monitoring Unit"
                  className="w-full h-[40px] px-3.5 bg-[#F4F8FE] border border-[#D8E6F8] rounded-[10px] text-[13.5px] text-[#10234B] focus:outline-none focus:border-[#0878F5]"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-4 border-t border-[#EAF1F8]">
                <button
                  type="button"
                  onClick={() => setIsInviteModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-[#DCE7F6] text-[13px] font-bold text-[#536A8A] hover:bg-[#F2F7FE] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-[#0878F5] hover:bg-[#1262C7] text-white text-[13px] font-bold shadow-md cursor-pointer"
                >
                  Send Invitation
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ────────────────────────────────────────────────────────────
          5. EDIT USER MODAL DIALOG
          ──────────────────────────────────────────────────────────── */}
      {isEditModalOpen && editingUser && (
        <div className="fixed inset-0 z-50 bg-[#071F43]/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-[24px] border border-[#D6E5F8] shadow-2xl w-full max-w-lg p-6 animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between pb-4 border-b border-[#EAF1F8]">
              <div>
                <h3 className="text-[19px] font-[750] text-[#10234B]">
                  Edit User: {editingUser.name}
                </h3>
                <p className="text-[12.5px] text-[#607B9F] mt-0.5">
                  Update role assignment and permissions.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsEditModalOpen(false)}
                className="p-1.5 text-[#7890AE] hover:text-[#10234B] rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleEditSubmit} className="space-y-4 pt-4">
              <div>
                <label className="block text-[12px] font-bold text-[#10234B] uppercase tracking-wider mb-1">
                  Role Assignment
                </label>
                <select
                  value={editingUser.role}
                  onChange={(e) =>
                    setEditingUser({ ...editingUser, role: e.target.value as UserRole })
                  }
                  className="w-full h-[40px] px-3 bg-[#F4F8FE] border border-[#D8E6F8] rounded-[10px] text-[13px] text-[#10234B] focus:outline-none focus:border-[#0878F5]"
                >
                  <option value="Neurologist">Neurologist</option>
                  <option value="EEG Technologist">EEG Technologist</option>
                  <option value="Administrator">Administrator</option>
                </select>
              </div>

              <div>
                <label className="block text-[12px] font-bold text-[#10234B] uppercase tracking-wider mb-1">
                  Access Level (1-5)
                </label>
                <div className="flex items-center gap-2 h-[40px] px-3 bg-[#F4F8FE] border border-[#D8E6F8] rounded-[10px]">
                  {[1, 2, 3, 4, 5].map((lvl) => (
                    <button
                      key={lvl}
                      type="button"
                      onClick={() =>
                        setEditingUser({ ...editingUser, accessLevel: lvl })
                      }
                      className={`w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-bold cursor-pointer transition-colors ${
                        lvl <= editingUser.accessLevel
                          ? 'bg-[#0878F5] text-white'
                          : 'bg-[#D2E2F6] text-[#607B9F]'
                      }`}
                    >
                      {lvl}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-[12px] font-bold text-[#10234B] uppercase tracking-wider mb-1">
                  Account Status
                </label>
                <select
                  value={editingUser.status}
                  onChange={(e) =>
                    setEditingUser({ ...editingUser, status: e.target.value as UserStatus })
                  }
                  className="w-full h-[40px] px-3 bg-[#F4F8FE] border border-[#D8E6F8] rounded-[10px] text-[13px] text-[#10234B] focus:outline-none focus:border-[#0878F5]"
                >
                  <option value="Active">Active</option>
                  <option value="Invited">Invited</option>
                  <option value="Suspended">Suspended</option>
                </select>
              </div>

              <div className="flex items-center justify-end gap-3 pt-4 border-t border-[#EAF1F8]">
                <button
                  type="button"
                  onClick={() => setIsEditModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-[#DCE7F6] text-[13px] font-bold text-[#536A8A] hover:bg-[#F2F7FE] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-[#0878F5] hover:bg-[#1262C7] text-white text-[13px] font-bold shadow-md cursor-pointer"
                >
                  Save Changes
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
