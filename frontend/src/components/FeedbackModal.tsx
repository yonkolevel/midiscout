import * as React from 'react';
import XmarkFill from './icons/XmarkFill';
import { usePostHog } from 'posthog-js/react';
import { useState, useEffect } from 'react';
import { Survey } from 'posthog-js';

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

const FeedbackModal: React.FunctionComponent<IModalProps> = (props) => {
  const posthog = usePostHog();
  const [survey, setSurvey] = useState<Survey | null>(null);
  const [selectedEmojis, setSelectedEmojis] = useState<string[]>([]);
  const [message, setMessage] = useState('');
  const [showThankYou, setShowThankYou] = useState(false);

  useEffect(() => {
    posthog.getActiveMatchingSurveys((surveys) => {
      const feedbackSurvey = surveys.filter(
        (survey) => survey.id === '018d5bea-f96d-0000-75ac-a13d86e480b0'
      )[0];
      if (feedbackSurvey) {
        setSurvey(feedbackSurvey);
        posthog.capture('survey shown', {
          $survey_id: feedbackSurvey.id,
          $survey_name: feedbackSurvey.name,
        });
      }
    });
  }, []);

  if (!survey) return null;

  const handleTextAreaChange = (
    event: React.FormEvent<HTMLTextAreaElement>
  ) => {
    setMessage(event.currentTarget.value);
  };

  const submitFeedback = () => {
    posthog.capture('survey sent', {
      $survey_id: survey.id,
      $survey_name: survey.name,
      $survey_response: message,
      $survey_response_1: selectedEmojis,
    });

    setShowThankYou(true);
  };

  if (showThankYou) {
    return (
      <dialog id='my_modal_5' className='modal modal-bottom sm:modal-middle'>
        <div className='modal-box'>
          <div className='flex items-center justify-between'>
            <h3 className='font-bold text-lg'>Thank you for your feedback!</h3>
            <form method='dialog'>
              <button
                className='btn btn-ghost'
                onClick={() => {
                  setShowThankYou(false);
                  setMessage('');
                  setSelectedEmojis([]);
                  document.getElementById('my_modal_5');
                }}
              >
                <XmarkFill />
              </button>
            </form>
          </div>
        </div>
      </dialog>
    );
  }

  return (
    //  <button className="btn" onClick={()=>document.getElementById('my_modal_5').showModal()}>open modal</button>

    <dialog id='my_modal_5' className='modal modal-bottom sm:modal-middle'>
      <div className='modal-box'>
        <div className='flex items-center justify-between'>
          <h3 className='font-bold text-lg'>{survey.questions[0]?.question}</h3>
          <form method='dialog'>
            <button
              className='btn btn-ghost'
              onClick={() => document.getElementById('my_modal_5')}
            >
              <XmarkFill />
            </button>
          </form>
        </div>
        <p className='py-4 text-ghost text-xs'>
          survey.questions[0]?.question
          {survey.questions[1]?.question}
          {/* Pick as many as you like */}
        </p>

        <div className='grid grid-cols-5 items-center py-8'>
          {emojiOptions.map((emoji) => (
            <button
              className={`btn btn-ghost ${
                selectedEmojis.includes(emoji) ? 'border-orange' : "'"
              }`}
              onClick={() => {
                if (selectedEmojis.includes(emoji)) {
                  setSelectedEmojis((emojis) =>
                    emojis.filter((e) => e !== emoji)
                  );
                  return;
                }
                setSelectedEmojis((emojis) => [...emojis, emoji]);
              }}
            >
              <span className='text-2xl'>{emoji}</span>
            </button>
          ))}
        </div>
        <textarea
          placeholder='Write your feedback here'
          className='textarea textarea-bordered textarea-lg w-full'
          onChange={handleTextAreaChange}
        ></textarea>

        <button
          className='btn btn-primary mt-4 block w-full text-white'
          onClick={submitFeedback}
        >
          Share Feedback
        </button>
      </div>
    </dialog>
  );
};

export default FeedbackModal;
