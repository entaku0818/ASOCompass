import '@testing-library/jest-dom'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import AddAppModal from '@/components/AddAppModal'
import { fetchAppInfo } from '@/lib/api'
jest.mock('@/lib/api', () => ({fetchAppInfo: jest.fn()}))
const lookup = fetchAppInfo as jest.Mock
const app = {name:'Spotify',bundle_id:'com.spotify.music',store_url:'https://play.google.com/store/apps/details?id=com.spotify.music',developer:'Spotify',icon_url:'',platform:'android'}
beforeEach(()=>jest.resetAllMocks())
function pasteURL(value = app.store_url) { fireEvent.change(screen.getByLabelText('ストアURLから簡単に追加'),{target:{value}}); fireEvent.click(screen.getByRole('button',{name:'情報を取得'})) }
it('fills real metadata from a Play URL and submits after confirmation',async()=>{
 lookup.mockResolvedValue(app);const save=jest.fn();render(<AddAppModal isOpen onClose={()=>{}} onSubmit={save} isSubmitting={false}/>);
 pasteURL();await waitFor(()=>expect(screen.getByPlaceholderText('My App')).toHaveValue('Spotify'));
 expect(lookup).toHaveBeenCalledWith('com.spotify.music','android');
 fireEvent.click(screen.getByRole('button',{name:'追加'}));expect(save).toHaveBeenCalledWith({name:'Spotify',bundle_id:'com.spotify.music',platform:'android',store_url:app.store_url});
 fireEvent.change(screen.getByLabelText('ストアURLから簡単に追加'),{target:{value:'https://apps.apple.com/jp/app/id123'}});
 expect(screen.getByRole('button',{name:'追加'})).toBeDisabled();
})
it('discards stale lookup responses when input changes',async()=>{
 let finish!: (v:typeof app)=>void;lookup.mockImplementation(()=>new Promise(resolve=>{finish=resolve}));
 render(<AddAppModal isOpen onClose={()=>{}} onSubmit={()=>{}} isSubmitting={false}/>);pasteURL();
 fireEvent.change(screen.getByLabelText('ストアURLから簡単に追加'),{target:{value:'https://apps.apple.com/jp/app/id123'}});
 await act(async()=>finish(app));expect(screen.getByPlaceholderText('My App')).toHaveValue('');
})
it('explains lookup failure and retains manual addition',async()=>{
 lookup.mockRejectedValue(new Error('offline'));render(<AddAppModal isOpen onClose={()=>{}} onSubmit={()=>{}} isSubmitting={false}/>);pasteURL();
 expect(await screen.findByRole('alert')).toHaveTextContent('再試行');expect(screen.getByPlaceholderText('My App')).toBeEnabled();
})
