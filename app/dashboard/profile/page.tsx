"use client";

import { useState } from "react";
import { ExternalLink, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { useSession, updateUser } from "@/lib/auth-client";
import {
  AccountPage,
  AccountPanel,
} from "@/components/dashboard/account-page";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export default function ProfilePage() {
  const { data: session, refetch } = useSession();
  const user = session?.user;

  return (
    <AccountPage
      title="Profile"
      description="How you appear in GHA View. Changes here don't affect GitHub."
    >
      {user && (
        <>
          <AccountPanel title="Your details">
            {/* Remounts with the saved values after an update */}
            <ProfileForm
              key={`${user.name}|${user.image}`}
              name={user.name}
              image={user.image ?? ""}
              onSaved={refetch}
            />
          </AccountPanel>

          <AccountPanel title="Account">
            <dl className="divide-y divide-border border-t border-border text-[15px]">
              <div className="flex flex-wrap justify-between gap-x-6 gap-y-1 py-3">
                <dt className="text-muted-foreground">Email</dt>
                <dd className="min-w-0 break-all">{user.email}</dd>
              </div>
              <div className="flex flex-wrap justify-between gap-x-6 gap-y-1 py-3">
                <dt className="text-muted-foreground">Member since</dt>
                <dd>
                  {user.createdAt
                    ? new Date(user.createdAt).toLocaleDateString(undefined, {
                        dateStyle: "long",
                      })
                    : "—"}
                </dd>
              </div>
              <div className="flex flex-wrap justify-between gap-x-6 gap-y-1 pt-3">
                <dt className="text-muted-foreground">GitHub access</dt>
                <dd>
                  <a
                    href={`https://github.com/settings/connections/applications/${process.env.NEXT_PUBLIC_GITHUB_CLIENT_ID}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 hover:underline"
                  >
                    Manage on GitHub
                    <ExternalLink className="h-3.5 w-3.5 text-muted-foreground" />
                  </a>
                </dd>
              </div>
            </dl>
          </AccountPanel>
        </>
      )}
    </AccountPage>
  );
}

function ProfileForm({
  name: savedName,
  image: savedImage,
  onSaved,
}: {
  name: string;
  image: string;
  onSaved: () => Promise<void>;
}) {
  const [name, setName] = useState(savedName);
  const [image, setImage] = useState(savedImage);
  const [isSaving, setIsSaving] = useState(false);
  const hasChanges = name.trim() !== savedName || image.trim() !== savedImage;

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setIsSaving(true);
    try {
      const { error } = await updateUser({
        name: name.trim(),
        image: image.trim(),
      });
      if (error) throw new Error(error.message);
      await onSaved();
      toast.success("Profile saved");
    } catch (error) {
      console.error("Failed to save profile:", error);
      toast.error("Couldn't save your profile. Please try again.");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <Avatar className="h-16 w-16">
        <AvatarImage src={image || undefined} alt="" />
        <AvatarFallback className="bg-secondary text-lg font-semibold text-muted-foreground">
          {initials(name)}
        </AvatarFallback>
      </Avatar>
      <div className="space-y-2">
        <Label htmlFor="name">Display name</Label>
        <Input
          id="name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          autoComplete="name"
          required
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor="image">Picture URL</Label>
        <Input
          id="image"
          type="url"
          value={image}
          onChange={(e) => setImage(e.target.value)}
          placeholder="https://"
        />
      </div>
      <Button
        type="submit"
        disabled={!hasChanges || !name.trim() || isSaving}
      >
        {isSaving && <Loader2 className="animate-spin" />}
        Save changes
      </Button>
    </form>
  );
}

function initials(name: string): string {
  const letters = name
    .split(" ")
    .map((part) => part[0])
    .join("");
  return (letters || "U").slice(0, 2).toUpperCase();
}
