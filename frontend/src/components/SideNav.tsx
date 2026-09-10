import * as React from 'react';
import { useMemo } from 'react';
import EllipsisMessage from './icons/EllipsisMessage';
import TreeSection from './sidebar/TreeSection';
import DeviceTreeNode from './sidebar/DeviceTreeNode';
import ProfileTreeNode from './sidebar/ProfileTreeNode';
import { AppMode, Profile } from '../types/profiles';

export type Device = {
  name: string;
  id: string;
  isConnected?: boolean;
};

interface SideNavProps {
  devices: Device[];
  favorites: string[];
  selectedDevice?: string;
  isCollapsed: boolean;
  onSelectedDeviceChange?: (device: string | undefined) => void;
  onToggleFavorite?: (deviceId: string) => void;
  onToggleCollapse?: () => void;
  // Virtual destination and output spy props
  isVirtualEnabled?: boolean;
  onToggleVirtual?: (enabled: boolean) => void;
  isVirtualOutputEnabled?: boolean;
  onToggleVirtualOutput?: (enabled: boolean) => void;
  onSendTestNote?: () => void;
  outputPorts?: string[];
  routingDisabled?: boolean;
  spyingOutputs?: string[];
  onToggleSpyOutput?: (outputName: string, enabled: boolean) => void;
  // Profile/emulation props
  appMode?: AppMode;
  profiles?: Profile[];
  profileLibraryReady?: boolean;
  profileLibraryWarnings?: boolean;
  selectedProfileId?: string | null;
  onSelectProfile?: (id: string | null) => void;
  onDeleteProfile?: (id: string) => void;
  onRecordProfile?: () => void;
}

const ProfilesIcon = () => (
  <svg width={14} height={14} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
    <rect x="4" y="2" width="16" height="20" rx="2" />
    <line x1="8" y1="6" x2="16" y2="6" />
    <line x1="8" y1="10" x2="16" y2="10" />
    <line x1="8" y1="14" x2="12" y2="14" />
  </svg>
);

const StarIcon = () => (
  <svg width={14} height={14} viewBox="0 0 24 24" fill="currentColor">
    <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
  </svg>
);

const PlugIcon = () => (
  <svg width={14} height={14} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
    <path d="M12 2v6M8 2v4M16 2v4" />
    <rect x="6" y="8" width="12" height="8" rx="2" />
    <path d="M12 16v6" />
  </svg>
);

const CollapseIcon: React.FC<{ collapsed: boolean }> = ({ collapsed }) => (
  <svg
    width={16}
    height={16}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={2}
    className={`transition-transform ${collapsed ? 'rotate-180' : ''}`}
  >
    <path d="M11 17l-5-5 5-5M18 17l-5-5 5-5" />
  </svg>
);

const SourceIcon = () => (
  <svg width={14} height={14} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
    <circle cx="12" cy="12" r="3" />
    <path d="M12 2v4M12 18v4M4.93 4.93l2.83 2.83M16.24 16.24l2.83 2.83M2 12h4M18 12h4M4.93 19.07l2.83-2.83M16.24 7.76l2.83-2.83" />
  </svg>
);

const SideNav: React.FunctionComponent<SideNavProps> = ({
  devices,
  favorites,
  selectedDevice,
  isCollapsed,
  onSelectedDeviceChange,
  onToggleFavorite,
  onToggleCollapse,
  isVirtualEnabled = false,
  onToggleVirtual,
  isVirtualOutputEnabled = false,
  onToggleVirtualOutput,
  onSendTestNote,
  outputPorts = [],
  routingDisabled = false,
  spyingOutputs = [],
  onToggleSpyOutput,
  appMode = 'monitor',
  profiles = [],
  profileLibraryReady = true,
  profileLibraryWarnings = false,
  selectedProfileId,
  onSelectProfile,
  onDeleteProfile,
  onRecordProfile,
}) => {
  const favoriteDevices = useMemo(
    () => devices.filter((d) => favorites.includes(d.id)),
    [devices, favorites]
  );

  const handleDeviceClick = (deviceId: string) => {
    if (selectedDevice === deviceId) {
      onSelectedDeviceChange?.(undefined);
    } else {
      onSelectedDeviceChange?.(deviceId);
    }
  };

  const handleToggleFavorite = (deviceId: string) => {
    onToggleFavorite?.(deviceId);
  };

  // Collapsed view
  if (isCollapsed) {
    return (
      <div className="flex flex-col h-full bg-base-300 border-r border-subtle w-12">
        {/* Expand button */}
        <button
          className="p-3 hover:bg-subtle transition-colors"
          onClick={onToggleCollapse}
          title="Expand sidebar"
        >
          <CollapseIcon collapsed={true} />
        </button>

        {/* Collapsed device indicators */}
        <div className="flex-1 flex flex-col items-center py-2 gap-1">
          {appMode === 'monitor' && devices.slice(0, 5).map((device) => (
            <button
              key={device.id}
              className={`w-8 h-8 rounded flex items-center justify-center transition-colors ${
                selectedDevice === device.id
                  ? 'bg-secondary/20 text-secondary'
                  : 'hover:bg-subtle text-base-content/60'
              }`}
              onClick={() => handleDeviceClick(device.id)}
              aria-pressed={selectedDevice === device.id}
              title={device.name}
            >
              <span className={`status-dot-lg ${device.isConnected ? 'bg-success' : 'bg-error'}`} />
            </button>
          ))}
          {appMode === 'monitor' && devices.length > 5 && (
            <span className="text-xxs text-base-content/40">+{devices.length - 5}</span>
          )}
        </div>

        {/* Collapsed footer */}
        <div className="p-2 border-t border-subtle">
          <button
            className="w-8 h-8 flex items-center justify-center text-base-content/60 hover:text-base-content hover:bg-subtle rounded transition-colors"
            onClick={() => {
              const modal = document.getElementById('my_modal_5') as HTMLDialogElement;
              modal?.showModal();
            }}
            title="Share feedback"
          >
            <EllipsisMessage />
          </button>
        </div>
      </div>
    );
  }

  // Expanded view
  return (
    <div className="flex flex-col h-full bg-base-300 border-r border-subtle">
      {/* Header with collapse button */}
      <div className="flex items-center justify-between px-3 py-2 border-b border-subtle">
        <span className="text-xs font-semibold text-base-content/60 uppercase tracking-wider">
          {appMode === 'monitor' ? 'Devices' : 'Profiles / Output'}
        </span>
        <button
          className="p-1 hover:bg-subtle rounded transition-colors"
          onClick={onToggleCollapse}
          title="Collapse sidebar"
        >
          <CollapseIcon collapsed={false} />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto py-2">
        {appMode === 'emulate' ? (
          /* Profiles Section (emulate mode) */
          <TreeSection
            title="Profiles"
            icon={<ProfilesIcon />}
            count={profiles.length}
            defaultExpanded={true}
          >
            {profiles.length === 0 ? (
              <div className="px-3 py-4 text-xs text-base-content/50">
                {profileLibraryReady && !profileLibraryWarnings ? 'No profiles saved yet' : 'Profile library unavailable or incomplete. See library status.'}
              </div>
            ) : (
              profiles.map((profile) => (
                <ProfileTreeNode
                  key={profile.id}
                  name={profile.name}
                  id={profile.id}
                  controlCount={profile.controls?.length || 0}
                  isSelected={selectedProfileId === profile.id}
                  onClick={() => onSelectProfile?.(selectedProfileId === profile.id ? null : profile.id)}
                  onDelete={() => onDeleteProfile?.(profile.id)}
                />
              ))
            )}
            {onRecordProfile && (
              <div className="px-3 py-1.5">
                <button
                  className="btn btn-xs btn-outline btn-primary w-full"
                  onClick={onRecordProfile}
                >
                  + New Profile
                </button>
              </div>
            )}
          </TreeSection>
        ) : (
          <>
            {/* Favorites Section (monitor mode) */}
            {favoriteDevices.length > 0 && (
              <TreeSection
                title="Favorites"
                icon={<StarIcon />}
                count={favoriteDevices.length}
              >
                {favoriteDevices.map((device) => (
                  <DeviceTreeNode
                    key={device.id}
                    name={device.name}
                    id={device.id}
                    isSelected={selectedDevice === device.id}
                    isFavorite={true}
                    isConnected={device.isConnected ?? true}
                    onClick={() => handleDeviceClick(device.id)}
                    onToggleFavorite={() => handleToggleFavorite(device.id)}
                  />
                ))}
              </TreeSection>
            )}

            {/* All Devices Section (monitor mode) */}
            <TreeSection
              title="All Devices"
              icon={<PlugIcon />}
              count={devices.length}
            >
              {devices.length === 0 ? (
                <div className="px-3 py-4 text-xs text-base-content/50">
                  No MIDI devices connected
                </div>
              ) : (
                devices.map((device) => (
                  <DeviceTreeNode
                    key={device.id}
                    name={device.name}
                    id={device.id}
                    isSelected={selectedDevice === device.id}
                    isFavorite={favorites.includes(device.id)}
                    isConnected={device.isConnected ?? true}
                    onClick={() => handleDeviceClick(device.id)}
                    onToggleFavorite={() => handleToggleFavorite(device.id)}
                  />
                ))
              )}
            </TreeSection>
          </>
        )}
        {/* Sources Section - always visible */}
        <TreeSection
          title={appMode === 'monitor' ? 'Virtual Input / Output' : 'Output'}
          icon={<SourceIcon />}
          defaultExpanded={true}
        >
          {appMode === 'monitor' && <>
          {/* Virtual Destination */}
          <label className="flex items-center gap-2 px-3 py-1.5 hover:bg-subtle cursor-pointer">
            <input
              type="checkbox"
              disabled={routingDisabled}
              className="checkbox checkbox-xs checkbox-primary"
              checked={isVirtualEnabled}
              onChange={(e) => onToggleVirtual?.(e.target.checked)}
            />
            <span className="text-xs">Act as destination for other programs</span>
          </label>

          </>}
          {/* Virtual Output */}
          <label className="flex items-center gap-2 px-3 py-1.5 hover:bg-subtle cursor-pointer">
            <input
              type="checkbox"
              disabled={routingDisabled}
              className="checkbox checkbox-xs checkbox-primary"
              checked={isVirtualOutputEnabled}
              onChange={(e) => onToggleVirtualOutput?.(e.target.checked)}
            />
            <span className="text-xs">Act as MIDI source for other programs</span>
          </label>

          {/* Test Note Button */}
          {isVirtualOutputEnabled && (
            <div className="px-3 py-1">
              <button
                className="btn btn-xs btn-outline btn-primary w-full"
                onClick={onSendTestNote}
                disabled={routingDisabled}
              >
                Send Test Note (C4)
              </button>
            </div>
          )}

          {/* Spy on Outputs */}
          {appMode === 'monitor' && outputPorts.length > 0 && (
            <TreeSection
              title="Spy on output to destinations"
              defaultExpanded={true}
              nested
            >
              {outputPorts.map((port) => (
                <label
                  key={port}
                  className="flex items-center gap-2 px-3 py-1.5 hover:bg-subtle cursor-pointer"
                >
                  <input
                    type="checkbox"
                    disabled={routingDisabled}
                    className="checkbox checkbox-xs checkbox-primary"
                    checked={spyingOutputs.includes(port)}
                    onChange={(e) => onToggleSpyOutput?.(port, e.target.checked)}
                  />
                  <span className="text-xs truncate" title={port}>{port}</span>
                </label>
              ))}
            </TreeSection>
          )}
        </TreeSection>

      </div>

      {/* Footer */}
      <div className="p-3 border-t border-subtle">
        <button
          className="flex items-center gap-2 w-full px-3 py-2 text-xs text-base-content/60 hover:text-base-content hover:bg-subtle rounded-md transition-colors"
          onClick={() => {
            const modal = document.getElementById('my_modal_5') as HTMLDialogElement;
            modal?.showModal();
          }}
        >
          <EllipsisMessage />
          Share feedback
        </button>
      </div>
    </div>
  );
};

export default SideNav;
