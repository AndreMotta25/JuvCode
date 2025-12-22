import React, { useState } from "react";
import { ChevronUp, ChevronDown, FileText, Brain } from "lucide-react";
import { Button } from "@/components/ui/button";
import { IpcClient } from "@/ipc/ipc_client";
import { useAtomValue } from "jotai";
import { selectedAppIdAtom } from "@/atoms/appAtoms";

interface SmartContextFile {
  path: string;
  score: number;
  keywords?: string[];
}

interface DyadSmartContextProps {
  children: React.ReactNode;
}

export const DyadSmartContext: React.FC<DyadSmartContextProps> = ({
  children,
}) => {
  const [isExpanded, setIsExpanded] = useState(false);
  const appId = useAtomValue(selectedAppIdAtom);
  const [visibleCount, setVisibleCount] = useState(10);

  // Parse content (JSON)
  let files: SmartContextFile[] = [];
  try {
    if (typeof children === "string") {
      files = JSON.parse(children);
    }
  } catch (e) {
    console.error("Failed to parse Smart Context data", e);
  }

  if (files.length === 0) return null;

  return (
    <div
      className="relative bg-(--background-lightest) dark:bg-zinc-900 hover:bg-(--background-lighter) rounded-lg px-4 py-2 border my-2 cursor-pointer border-border"
      onClick={() => setIsExpanded(!isExpanded)}
      role="button"
      aria-expanded={isExpanded}
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          setIsExpanded(!isExpanded);
        }
      }}
    >
      {/* Top-left label badge */}
      <div
        className="absolute top-2 left-2 flex items-center gap-1 px-2 py-0.5 rounded text-xs font-semibold text-purple-500 bg-white dark:bg-zinc-900"
        style={{ zIndex: 1 }}
      >
        <Brain size={16} className="text-purple-500" />
        <span>Smart Context</span>
      </div>

      {/* File count when collapsed */}
      <div className="absolute top-2 left-36 flex items-center">
        <span className="px-1.5 py-0.5 bg-gray-100 dark:bg-zinc-800 text-xs rounded text-gray-600 dark:text-gray-300">
          {files.length} file{files.length !== 1 ? "s" : ""}
        </span>
      </div>

      {/* Indicator icon */}
      <div className="absolute top-2 right-2 p-1 text-gray-500">
        {isExpanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
      </div>

      {/* Main content with smooth transition */}
      <div
        className="pt-6 overflow-hidden transition-all duration-300 ease-in-out"
        style={{
          maxHeight: isExpanded ? "2000px" : "0px",
          opacity: isExpanded ? 1 : 0,
          marginBottom: isExpanded ? "0" : "-6px", // Compensate for padding
        }}
      >
        <div className="mb-3">
          <div className="flex flex-col gap-1 mt-2">
            {files.slice(0, visibleCount).map((file, index) => {
              const fileName = file.path.split(/[/\\]/).pop() || file.path;
              
              return (
                <div
                  key={index}
                  className="flex items-center justify-between px-2 py-1.5 bg-gray-50 dark:bg-zinc-800/50 rounded-md hover:bg-gray-100 dark:hover:bg-zinc-800 transition-colors group"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <FileText
                      size={14}
                      className="text-gray-500 dark:text-gray-400 flex-shrink-0"
                    />
                    <div className="flex flex-col min-w-0">
                        <div className="text-sm font-medium text-gray-700 dark:text-gray-300 truncate" title={file.path}>
                            {fileName}
                        </div>
                        <div className="text-xs text-gray-400 truncate hidden group-hover:block" title={file.path}>
                            {file.path}
                        </div>
                    </div>
                  </div>
                  
                  <div className="flex items-center gap-2 flex-shrink-0 ml-2">
                    <span className="text-xs text-gray-400 bg-gray-100 dark:bg-zinc-900 px-1.5 py-0.5 rounded">
                        {Math.round(file.score)}%
                    </span>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-6 w-6 p-0 opacity-0 group-hover:opacity-100 transition-opacity"
                      onClick={(e) => {
                        e.stopPropagation();
                        if (appId) {
                          IpcClient.getInstance().showItemInFolder(file.path);
                        }
                      }}
                      title="Open in folder"
                    >
                      <FolderOpenIcon size={12} />
                    </Button>
                  </div>
                </div>
              );
            })}
            
            {files.length > visibleCount && (
              <div className="w-full mt-2 text-center">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={(e) => {
                    e.stopPropagation();
                    setVisibleCount((c) => c + 10);
                  }}
                  className="text-xs h-6"
                >
                  Show more ({files.length - visibleCount})
                </Button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

// Helper icon
const FolderOpenIcon = ({ size }: { size: number }) => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="m6 14 1.45-2.9A2 2 0 0 1 9.24 10H20a2 2 0 0 1 1.94 2.5l-1.55 6a2 2 0 0 1-1.94 1.5H4a2 2 0 0 1-2-2V5c0-1.1.9-2 2-2h3.93a2 2 0 0 1 1.66.9l.82 1.2a2 2 0 0 0 1.66.9H18a2 2 0 0 1 2 2v2" />
  </svg>
);
