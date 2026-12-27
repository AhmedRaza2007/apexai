'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { Menu, Plus, Key, Database, Search, Sun, Moon } from 'lucide-react';
import { Button } from '@/components/ui/button';

interface NavbarProps {
  onMenuToggle: () => void;
  title?: string;
  isAIConnected: boolean;
  isDBConnected: boolean;
}

export function Navbar({
  onMenuToggle,
  title = 'AI Business Dashboard',
  isAIConnected,
  isDBConnected,
}: NavbarProps) {
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');

  useEffect(() => {
    const timer = setTimeout(() => {
      try {
        const saved = localStorage.getItem('apexai_theme');
        if (saved === 'light') {
          document.documentElement.classList.remove('dark');
          document.documentElement.classList.add('light');
          setTheme('light');
        }
      } catch {}
    }, 0);
    return () => clearTimeout(timer);
  }, []);

  const toggleTheme = () => {
    const next = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    document.documentElement.classList.remove('dark', 'light');
    document.documentElement.classList.add(next);
    try {
      localStorage.setItem('apexai_theme', next);
    } catch {}
  };

  return (
    <header className="sticky top-0 z-30 flex h-16 w-full items-center justify-between border-b border-slate-800/80 bg-[#0B0F19]/80 px-4 backdrop-blur-md lg:px-8">
      {/* Left: Mobile Menu & Current Page Title */}
      <div className="flex items-center gap-3">
        <button
          onClick={onMenuToggle}
          className="rounded-lg p-2 text-slate-400 hover:bg-slate-800 hover:text-white lg:hidden transition-colors"
          aria-label="Toggle navigation drawer"
        >
          <Menu className="h-5 w-5" />
        </button>
        <div>
          <h1 className="text-base font-semibold text-white tracking-tight">{title}</h1>
        </div>
      </div>

      {/* Center: Command Palette Trigger */}
      <button
        onClick={() => {
          window.dispatchEvent(
            new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true })
          );
        }}
        className="hidden md:flex items-center gap-2.5 rounded-xl border border-slate-800 bg-slate-900/60 px-3.5 py-1.5 text-xs text-slate-400 hover:border-slate-700 hover:text-slate-200 transition-colors shadow-sm"
      >
        <Search className="h-3.5 w-3.5 text-slate-500" />
        <span>Search commands, studios & tools...</span>
        <kbd className="rounded bg-slate-800/90 px-1.5 py-0.5 text-[10px] font-mono text-slate-400 border border-slate-700">
          Ctrl K
        </kbd>
      </button>

      {/* Right: Status Indicators & Quick Actions */}
      <div className="flex items-center gap-3">
        {/* Theme Toggle */}
        <button
          type="button"
          onClick={toggleTheme}
          aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
          title={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
          className="rounded-lg border border-slate-800 bg-slate-900/70 p-2 text-slate-300 hover:border-slate-700 hover:text-white transition-colors"
        >
          {theme === 'dark' ? <Sun className="h-4 w-4 text-amber-300" /> : <Moon className="h-4 w-4 text-blue-500" />}
        </button>

        {/* System Status Badges */}
        <div className="flex items-center gap-2">
          <div
            title={
              isAIConnected
                ? 'AI API Connected & Ready for live inferences'
                : 'AI API Key Not Configured (Set OPENAI_API_KEY in .env.local)'
            }
            className={`flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs border transition-colors ${
              isAIConnected
                ? 'bg-blue-950/60 text-blue-400 border-blue-800/50'
                : 'bg-amber-950/60 text-amber-400 border-amber-800/50'
            }`}
          >
            <Key className="h-3 w-3" />
            <span className="hidden sm:inline font-medium">
              {isAIConnected ? 'AI Ready' : 'Key Needed'}
            </span>
            <span className="sm:hidden font-medium">
              {isAIConnected ? 'Ready' : 'Setup'}
            </span>
          </div>

          <div
            title={
              isDBConnected
                ? 'Connected to Supabase PostgreSQL with Row Level Security'
                : 'Guest Mode: LocalStorage persistence active'
            }
            className={`flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs border transition-colors ${
              isDBConnected
                ? 'bg-emerald-950/60 text-emerald-400 border-emerald-800/50'
                : 'bg-slate-800/80 text-slate-400 border-slate-700/80'
            }`}
          >
            <Database className="h-3 w-3" />
            <span className="hidden sm:inline font-medium">
              {isDBConnected ? 'PostgreSQL RLS' : 'Guest Mode'}
            </span>
            <span className="sm:hidden font-medium">
              {isDBConnected ? 'DB' : 'Guest'}
            </span>
          </div>
        </div>

        {/* Quick New Chat Button */}
        <Link href="/chat">
          <Button size="sm" variant="primary" leftIcon={<Plus className="h-3.5 w-3.5" />}>
            <span className="hidden sm:inline">New Chat</span>
            <span className="sm:hidden">Chat</span>
          </Button>
        </Link>
      </div>
    </header>
  );
}
