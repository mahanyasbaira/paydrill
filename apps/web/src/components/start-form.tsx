import { useId, useRef, useState, type FormEvent } from "react";
import type { EngineInfo } from "../hooks/use-engine-info.ts";
import { EngineError, startRun } from "../lib/api.ts";
import { runPath, targetUrlProblem } from "../lib/route.ts";
import { Notice } from "./notice.tsx";

interface StartFormProps {
  engine: EngineInfo;
  initialUrl: string;
  navigate: (path: string) => void;
  onOffline: () => void;
}

export function StartForm({ engine, initialUrl, navigate, onOffline }: StartFormProps) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [targetUrl, setTargetUrl] = useState(initialUrl);
  const [problem, setProblem] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [isStarting, setIsStarting] = useState(false);

  const change = (value: string) => {
    setTargetUrl(value);
    setProblem(null);
    setFailure(null);
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const address = targetUrl.trim();
    const found = targetUrlProblem(address);
    setProblem(found);
    setFailure(null);
    if (found) return input.current?.focus();

    setIsStarting(true);
    try {
      const { runId } = await startRun(address);
      navigate(runPath(runId));
    } catch (error) {
      setIsStarting(false);
      setFailure(error instanceof Error ? error.message : String(error));
      if (error instanceof EngineError && error.kind === "offline") onOffline();
    }
  };

  return (
    <form className="start" onSubmit={submit} noValidate>
      <label htmlFor={id}>Target URL</label>
      <input
        ref={input}
        id={id}
        type="url"
        inputMode="url"
        autoComplete="url"
        spellCheck={false}
        placeholder="http://127.0.0.1:8080"
        value={targetUrl}
        aria-invalid={problem !== null}
        aria-describedby={`${id}-hint${problem ? ` ${id}-problem` : ""}`}
        onChange={(event) => change(event.target.value)}
      />
      {problem && (
        <p id={`${id}-problem`} className="field-problem" role="alert">
          {problem}
        </p>
      )}
      <p id={`${id}-hint`} className="hint">
        The deposit system to test. It needs the two /drill endpoints from the README.
      </p>

      {engine.status === "ready" && (
        <fieldset>
          <legend>Or use a sample target</legend>
          {engine.targets.length === 0 && <p className="hint">The engine has no sample targets running.</p>}
          {engine.targets.map((target) => (
            <label key={target.url} className="target">
              <input
                type="radio"
                name="sample-target"
                checked={targetUrl.trim() === target.url}
                onChange={() => change(target.url)}
              />
              <span>
                <strong>{target.name}</strong>
                <span className="target-description">{target.description}</span>
              </span>
            </label>
          ))}
        </fieldset>
      )}

      {failure && (
        <Notice tone="problem" title="The drill didn't start">
          <p>{failure}</p>
          <p>Check that the target is running and that this address is right, then start again.</p>
        </Notice>
      )}

      <button type="submit" className="button button-primary" disabled={isStarting || engine.status !== "ready"}>
        {isStarting ? "Starting drill" : "Start drill"}
      </button>
    </form>
  );
}
