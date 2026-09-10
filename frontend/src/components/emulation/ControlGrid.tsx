import { ReleaseNote } from '../../hooks/useNoteReleases';
import { ProfileControl } from '../../types/profiles';
import NotePad from './NotePad';
import CCSlider from './CCSlider';
import PitchBendSlider from './PitchBendSlider';

interface ControlGridProps {
  releaseNote: ReleaseNote;
  outputRoute: string;
  controls: ProfileControl[];
  disabled?: boolean;
  onSend?: (type: string, channel: number, number: number, value: number) => void;
}

const ControlGrid: React.FC<ControlGridProps> = ({ releaseNote, outputRoute, controls, disabled = false, onSend }) => {
  if (controls.length === 0) {
    return (
      <div className="flex items-center justify-center h-40 text-base-content/40 text-sm">
        No controls in this profile
      </div>
    );
  }

  return (
    <div
      className="grid gap-3 p-4"
      style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(120px, 1fr))' }}
    >
      {controls.map((control) => {
        switch (control.controlType) {
          case 'Note':
            return <NotePad releaseNote={releaseNote} outputRoute={outputRoute} key={control.id} control={control} disabled={disabled} onSend={onSend} />;
          case 'CC':
            return <CCSlider key={control.id} control={control} disabled={disabled} onSend={onSend} />;
          case 'PitchBend':
            return <PitchBendSlider key={control.id} control={control} disabled={disabled} onSend={onSend} />;
          case 'ChannelPressure':
            return <CCSlider key={control.id} control={control} disabled={disabled} onSend={onSend} />;
          default:
            return null;
        }
      })}
    </div>
  );
};

export default ControlGrid;
