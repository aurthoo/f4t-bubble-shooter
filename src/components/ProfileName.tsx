import { useState } from "react";
import { shortId } from "../utils/lobby";

const PROFILE_URL = "https://www.free4talk.com/external-app-client.html";

interface ProfileNameProps {
  id: string;
  className?: string;
}

export function ProfileName({ id, className }: ProfileNameProps) {
  const [failed, setFailed] = useState(false);
  const fallback = `Guest ${shortId(id)}`;
  const classes = ["profile-name", className].filter(Boolean).join(" ");

  if (failed || !id) {
    return <span className={classes}>{fallback}</span>;
  }

  return (
    <span className={classes}>
      <iframe
        title={`Profile for ${id}`}
        src={`${PROFILE_URL}?type=name&id=${encodeURIComponent(id)}`}
        sandbox="allow-scripts allow-same-origin"
        loading="lazy"
        onError={() => setFailed(true)}
      />
    </span>
  );
}