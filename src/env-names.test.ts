import { describeEnvNamesInDocs } from '@turystack/nestjs-config/testing'

describeEnvNamesInDocs({
	projectOwned: [
		'GOOGLE_IOS_CLIENT_ID',
	],
	testFileUrl: import.meta.url,
})
