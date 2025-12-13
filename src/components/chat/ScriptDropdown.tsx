import { Play, ChevronDown, Loader2 } from "lucide-react";
import { useAtomValue } from "jotai";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";
import { selectedAppIdAtom } from "@/atoms/appAtoms";
import { IpcClient } from "@/ipc/ipc_client";
import { useState, useEffect, useCallback } from "react";
import { showError } from "@/lib/toast";

interface Script {
  name: string;
  command: string;
}

export function ScriptDropdown() {
  const selectedAppId = useAtomValue(selectedAppIdAtom);
  const [scripts, setScripts] = useState<Script[]>([]);
  const [loading, setLoading] = useState(false);
  const [runningScript, setRunningScript] = useState<string | null>(null);

  // Carregar scripts do package.json
  const loadScripts = useCallback(async () => {
    if (!selectedAppId) return;
    
    setLoading(true);
    try {
      const scriptsData = await IpcClient.getInstance().getAppScripts(selectedAppId);
      const scriptList = Object.entries(scriptsData).map(([name, command]) => ({
        name,
        command,
      }));
      setScripts(scriptList);
    } catch (error) {
      console.error("Failed to load scripts:", error);
      setScripts([]);
    } finally {
      setLoading(false);
    }
  }, [selectedAppId]);

  // Executar script com segurança
  const runScript = useCallback(async (scriptName: string) => {
    if (!selectedAppId) return;
    
    setRunningScript(scriptName);
    try {
      await IpcClient.getInstance().runScript({
        appId: selectedAppId,
        script: scriptName,
      });
    } catch (error) {
      showError(error);
    } finally {
      setRunningScript(null);
    }
  }, [selectedAppId]);

  // Carregar scripts quando o app mudar
  useEffect(() => {
    loadScripts();
  }, [loadScripts]);

  if (!selectedAppId) {
    return null;
  }

  if (scripts.length === 0 && !loading) {
    return null;
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button 
          variant="outline" 
          size="sm" 
          className="gap-2"
          disabled={loading || scripts.length === 0}
        >
          {loading ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Play className="h-4 w-4" />
          )}
          Scripts
          <ChevronDown className="h-4 w-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-56">
        {scripts.map((script) => (
          <DropdownMenuItem
            key={script.name}
            onClick={() => runScript(script.name)}
            disabled={runningScript === script.name}
            className="gap-2"
          >
            {runningScript === script.name ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Play className="h-4 w-4" />
            )}
            <div className="flex flex-col">
              <span className="font-medium">{script.name}</span>
              <span className="text-xs text-muted-foreground truncate">
                {script.command}
              </span>
            </div>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}