import {Resend} from 'resend'
import ENV from './env'


const resend = new Resend(ENV.resend_api_key as string);

export default resend;
