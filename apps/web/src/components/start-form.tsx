import { useId, useRef, useState, type FormEvent } from "react";
import type { EngineInfo } from "../hooks/use-engine-info.ts";
import { EngineError, startRun } from "../lib/api.ts";
import { isSameTarget, runPath, targetUrlProblem } from "../lib/route.ts";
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
      {engine.status === "ready" && engine.targets.length > 0 && (
        <fieldset>
          <legend>Sample shops</legend>
          <div className="list">
            {engine.targets.map((target) => (
              <label key={target.url} className="choice">
                <span>
                  <strong>{target.name}</strong>
                  <span className="hint">{target.description}</span>
                </span>
                <input
                  type="radio"
                  name="sample-target"
                  checked={isSameTarget(targetUrl, target.url)}
                  onChange={() => change(target.url)}
                />
              </label>
            ))}
          </div>
        </fieldset>
      )}

      <label htmlFor={id}>{engine.status === "ready" && engine.targets.length > 0 ? "Or your own system" : "Your system"}</label>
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
        A testnet address with the two /drill endpoints from the README.
      </p>

      {failure && (
        <Notice tone="problem" title="The drill didn't start">
          <p>{failure}</p>
          <p>Check that the target is running and that this address is right, then start again.</p>
        </Notice>
      )}

      <button type="submit" className="button button-solid button-large" disabled={isStarting || engine.status !== "ready"}>
        {isStarting ? "Starting drill" : "Start drill"}
      </button>
    </form>
  );
}
