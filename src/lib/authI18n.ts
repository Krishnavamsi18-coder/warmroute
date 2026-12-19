import { I18n } from 'aws-amplify/utils';
import { translations } from '@aws-amplify/ui-react';

/** Amplify UI ships no Hindi dictionary — WarmRoute supplies the sign-in vocabulary. */
const hi: Record<string, string> = {
  'Sign In': 'साइन इन', 'Sign in': 'साइन इन करें', 'Signing in': 'साइन इन हो रहा है', 'Create Account': 'नया अकाउंट', 'Creating Account': 'अकाउंट बन रहा है',
  Email: 'ईमेल', 'Enter your Email': 'अपना ईमेल लिखें', 'Enter your email': 'अपना ईमेल लिखें', Password: 'पासवर्ड', 'Enter your Password': 'अपना पासवर्ड लिखें',
  'Confirm Password': 'पासवर्ड दोबारा', 'Please confirm your Password': 'पासवर्ड दोबारा लिखें', 'Forgot your password?': 'पासवर्ड भूल गए?',
  'Reset Password': 'पासवर्ड बदलें', 'Reset your password': 'अपना पासवर्ड बदलें', 'Send code': 'कोड भेजें', 'Sending': 'भेज रहे हैं', 'Back to Sign In': 'साइन इन पर वापस',
  'Confirmation Code': 'पुष्टि कोड', 'Enter your code': 'अपना कोड लिखें', 'Enter your Confirmation Code': 'अपना पुष्टि कोड लिखें', Confirm: 'पुष्टि करें', Confirming: 'पुष्टि हो रही है',
  'Resend Code': 'कोड फिर भेजें', 'We Emailed You': 'हमने आपको ईमेल भेजा है', 'Your code is on the way. To log in, enter the code we emailed to': 'कोड आ रहा है। लॉग इन के लिए वह कोड लिखें जो हमने भेजा है',
  'It may take a minute to arrive': 'आने में एक मिनट लग सकता है', 'Sign In with Google': 'Google से साइन इन', 'Sign Up with Google': 'Google से साइन अप', or: 'या',
  Name: 'नाम', 'Enter your Name': 'अपना नाम लिखें', 'Full Name': 'पूरा नाम', 'Show password': 'पासवर्ड दिखाएँ', 'Hide password': 'पासवर्ड छिपाएँ', Submit: 'भेजें', Submitting: 'भेज रहे हैं',
  'New Password': 'नया पासवर्ड', 'Code *': 'कोड *', 'Incorrect username or password.': 'ईमेल या पासवर्ड ग़लत है।', 'User does not exist.': 'यह अकाउंट मौजूद नहीं है।',
  'User already exists': 'यह अकाउंट पहले से है', 'Password must have at least 8 characters': 'पासवर्ड में कम से कम 8 अक्षर हों', 'Your passwords must match': 'दोनों पासवर्ड एक जैसे हों',
  'Password must have upper case letters': 'पासवर्ड में बड़े अक्षर हों', 'Password must have lower case letters': 'पासवर्ड में छोटे अक्षर हों', 'Password must have numbers': 'पासवर्ड में अंक हों',
  'Password must have special characters': 'पासवर्ड में विशेष चिह्न हों', 'Skip': 'छोड़ें',
};

I18n.putVocabularies(translations);
I18n.putVocabulariesForLanguage('hi', hi);

export function setAuthLanguage(lang: string) {
  I18n.setLanguage(lang === 'hi' ? 'hi' : 'en');
}
