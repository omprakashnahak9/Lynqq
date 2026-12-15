import React from 'react';
import {
  ArrowUpRight,
  BookOpen,
  ChevronDown,
  ChevronRight,
  Folder,
  FolderOpen,
} from 'lucide-react';
import type { PublicInfoPageId } from '../data/siteInfo';

export interface DocumentModuleTopic {
  id: string;
  title: string;
}

export interface DocumentModuleGroup {
  id: string;
  number: string;
  title: string;
  tag: string;
  topics: ReadonlyArray<DocumentModuleTopic>;
}

export interface SidebarQuickLink {
  label: string;
  page: PublicInfoPageId;
  emphasized?: boolean;
}

interface DocumentModuleSidebarProps {
  heading: string;
  modules: ReadonlyArray<DocumentModuleGroup>;
  expandedModuleId: string;
  activeTopicId: string;
  navLabel: string;
  quickLinks: ReadonlyArray<SidebarQuickLink>;
  onSelectModule: (moduleId: string, firstTopicId: string) => void;
  onSelectTopic: (e: React.MouseEvent<HTMLAnchorElement>, topicId: string, moduleId: string) => void;
  onNavigatePage: (page: PublicInfoPageId) => void;
}

export const DocumentModuleSidebar: React.FC<DocumentModuleSidebarProps> = ({
  heading,
  modules,
  expandedModuleId,
  activeTopicId,
  navLabel,
  quickLinks,
  onSelectModule,
  onSelectTopic,
  onNavigatePage,
}) => {
  return (
    <aside className="lg:col-span-4">
      <div className="rounded-[26px] border border-[#0A131A]/[0.08] bg-[#F7F9FD] p-5 shadow-[0_18px_42px_-26px_rgba(10,19,26,0.18)] dark:border-white/[0.09] dark:bg-[#0B1222]/95 dark:shadow-[0_24px_54px_-24px_rgba(0,0,0,0.78)] sm:rounded-[30px] sm:p-6">
        {/* Top Module Header Row */}
        <div className="flex items-center justify-between gap-3 border-b border-[#0A131A]/[0.08] pb-4 dark:border-white/[0.08]">
          <h2 className="font-mono text-[11.5px] font-semibold tracking-[0.09em] text-[#0A131A]/85 uppercase dark:text-white/85">
            {heading}
          </h2>
          <span className="shrink-0 whitespace-nowrap rounded-full bg-[#0070FF]/[0.12] px-2.5 py-1 font-mono text-[11px] font-semibold text-[#0070FF] tabular-nums dark:bg-[#73EBFF]/[0.16] dark:text-[#73EBFF]">
            {modules.length} {modules.length === 1 ? 'Module' : 'Modules'}
          </span>
        </div>

        {/* Collapsible Module Accordion Tree */}
        <nav aria-label={navLabel} className="mt-4 flex flex-col gap-1.5">
          {modules.map((mod) => {
            const isExpanded = expandedModuleId === mod.id;
            const firstTopicId = mod.topics[0]?.id ?? '';

            return (
              <div key={mod.id} className="flex flex-col">
                <button
                  type="button"
                  aria-expanded={isExpanded}
                  onClick={() => onSelectModule(mod.id, firstTopicId)}
                  className={`group flex w-full cursor-pointer items-center justify-between gap-2.5 rounded-2xl px-3 py-2.5 text-left transition-all duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0070FF] ${
                    isExpanded
                      ? 'bg-[#0A131A] text-white shadow-[0_10px_24px_-12px_rgba(10,19,26,0.55)] dark:bg-[#132240] dark:ring-1 dark:ring-[#73EBFF]/25'
                      : 'text-[#0A131A]/85 hover:bg-[#0A131A]/[0.045] dark:text-white/85 dark:hover:bg-white/[0.055]'
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-2">
                    {isExpanded ? (
                      <ChevronDown
                        className="h-3.5 w-3.5 shrink-0 text-[#73EBFF]"
                        aria-hidden="true"
                      />
                    ) : (
                      <ChevronRight
                        className="h-3.5 w-3.5 shrink-0 text-[#0A131A]/45 transition-transform group-hover:translate-x-0.5 dark:text-white/45"
                        aria-hidden="true"
                      />
                    )}
                    {isExpanded ? (
                      <FolderOpen
                        className="h-4 w-4 shrink-0 text-[#73EBFF]"
                        aria-hidden="true"
                      />
                    ) : (
                      <Folder
                        className="h-4 w-4 shrink-0 text-[#0A131A]/55 group-hover:text-[#0070FF] dark:text-white/55 dark:group-hover:text-[#73EBFF]"
                        aria-hidden="true"
                      />
                    )}
                    <span
                      className={`truncate text-[13px] leading-snug font-semibold tracking-[-0.01em] ${
                        isExpanded ? 'text-[#73EBFF]' : 'text-[#0A131A] dark:text-white'
                      }`}
                    >
                      {mod.number}. {mod.title}
                    </span>
                  </span>

                  <span
                    className={`shrink-0 whitespace-nowrap rounded-full px-2.5 py-0.5 font-mono text-[10.5px] font-semibold tracking-[0.02em] ${
                      isExpanded
                        ? 'bg-[#73EBFF] text-[#051020]'
                        : 'bg-[#0A131A]/[0.06] text-[#0A131A]/60 dark:bg-white/[0.08] dark:text-white/60'
                    }`}
                  >
                    {mod.tag}
                  </span>
                </button>

                {isExpanded && mod.topics.length > 0 && (
                  <div className="mb-1.5 ml-5 mt-2 flex flex-col gap-0.5 border-l border-[#0A131A]/[0.1] pl-3.5 dark:border-white/[0.12]">
                    {mod.topics.map((topic) => {
                      const isActive = activeTopicId === topic.id;
                      return (
                        <a
                          key={topic.id}
                          href={`#${topic.id}`}
                          aria-current={isActive ? 'location' : undefined}
                          onClick={(e) => onSelectTopic(e, topic.id, mod.id)}
                          className={`group flex items-center gap-2 rounded-xl px-2.5 py-1.5 text-[12.5px] leading-[1.35] transition-colors ${
                            isActive
                              ? 'bg-[#0070FF]/[0.1] font-semibold text-[#0070FF] dark:bg-[#73EBFF]/[0.14] dark:text-[#73EBFF]'
                              : 'text-[#0A131A]/64 hover:bg-[#0A131A]/[0.04] hover:text-[#0A131A] dark:text-white/64 dark:hover:bg-white/[0.05] dark:hover:text-white'
                          }`}
                        >
                          <BookOpen
                            className={`h-3.5 w-3.5 shrink-0 transition-colors ${
                              isActive
                                ? 'text-[#0070FF] dark:text-[#73EBFF]'
                                : 'text-[#0A131A]/40 group-hover:text-[#0070FF] dark:text-white/40 dark:group-hover:text-[#73EBFF]'
                            }`}
                            aria-hidden="true"
                          />
                          <span className="truncate">{topic.title}</span>
                        </a>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </nav>

        {/* Cross-page quick links */}
        {quickLinks.length > 0 && (
          <div className="mt-5 border-t border-[#0A131A]/[0.08] pt-4 dark:border-white/[0.08]">
            <div className="flex flex-col gap-2">
              {quickLinks.map((link) => (
                <button
                  key={link.page}
                  type="button"
                  onClick={() => onNavigatePage(link.page)}
                  className={`inline-flex cursor-pointer items-center gap-1.5 text-left text-[13px] transition-opacity ${
                    link.emphasized
                      ? 'font-semibold text-[#0070FF] hover:opacity-75 dark:text-[#73EBFF]'
                      : 'font-medium text-[#0A131A]/65 hover:text-[#0A131A] dark:text-white/65 dark:hover:text-white'
                  }`}
                >
                  <span>{link.label}</span>
                  <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </aside>
  );
};
