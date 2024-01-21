import * as React from 'react';
import XmarkFill from './icons/XmarkFill';

interface IModalProps {}

const emojiOptions: string[] = [
  '🥵',
  '😒',
  '🤨',
  '😎',
  '🤩',
  '🤘',
  '🎉',
  '🤯',
  '🔥',
  '🚀',
  '💡',
];

const Modal: React.FunctionComponent<IModalProps> = (props) => {
  return (
    //  <button className="btn" onClick={()=>document.getElementById('my_modal_5').showModal()}>open modal</button>

    <dialog id='my_modal_5' className='modal modal-bottom sm:modal-middle'>
      <div className='modal-box'>
        <div className='flex items-center justify-between'>
          <h3 className='font-bold text-lg'>
            How do you feel about MIDI Scout?
          </h3>
          <form method='dialog'>
            <button
              className='btn btn-ghost'
              onClick={() => document.getElementById('my_modal_5')}
            >
              <XmarkFill />
            </button>
          </form>
        </div>
        <p className='py-4 text-ghost text-xs'>Pick as many as you like</p>

        <div className='grid grid-cols-5 items-center py-8'>
          {emojiOptions.map((emoji) => (
            <button className='btn btn-ghost'>
              <span className='text-2xl'>{emoji}</span>
            </button>
          ))}
        </div>
        <textarea
          placeholder='Write your feedback here'
          className='textarea textarea-bordered textarea-lg w-full'
        ></textarea>

        <button className='btn btn-primary mt-4 block w-full text-white'>Share Feedback</button>
      </div>
    </dialog>
  );
};

export default Modal;
